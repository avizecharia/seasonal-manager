import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import type * as Joi from 'joi';
import {
  ApproveClosingInput, CreatePaymentInput, CreatePurchaseInput, CreateSaleInput,
  CreateSupplierPaymentInput, SaleMode, UpdateOrderInput, UpdatePurchaseInput,
  approveClosingSchema, createPaymentSchema, createPurchaseSchema, createSaleSchema,
  createSupplierPaymentSchema, idParamSchema, updateOrderSchema, updatePurchaseSchema,
} from '@seasonal-manager/shared-types';
import { AssistantAction, AssistantActionAdapter, AssistantActionContext, AssistantActionResult } from './AssistantAction.contract';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { BoxEntity, CustomerEntity, PaymentEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';
import { SaleService } from '../../Transactions/Sale/Service/Sale.servise';
import { SaleTx } from '../../Transactions/Sale/Dal/Sale.dal';
import { PurchaseService } from '../../Transactions/Purchase/Service/Purchase.servise';
import { PaymentService } from '../../Payment/Service/Payment.servise';
import { ClosingService } from '../../Closing/Service/Closing.servise';

const SUPPORTED = new Set([
  'sale.create','order.create', 'order.update', 'order.cancel', 'order.activate', 'order.pickup',
  'purchase.create', 'purchase.update', 'purchase.remove', 'purchase.activate',
  'payment.customer', 'payment.supplier', 'check.redeem', 'season.close',
]);
const ORDER_REFRESH = ['orders', 'sales', 'inventory', 'customers', 'suppliers', 'summary'];
const PURCHASE_REFRESH = ['purchases', 'inventory', 'suppliers', 'expenses', 'summary'];
const PAYMENT_REFRESH = ['payments', 'customers', 'suppliers', 'summary', 'alerts-changed'];

function clean<T>(schema: Joi.Schema, input: unknown): T {
  return new JoiValidationPipe(schema).transform(input, { type: 'body' }) as T;
}
function target(action: AssistantAction): number {
  if (!Number.isSafeInteger(action.targetId) || action.targetId! < 1) throw new BadRequestException('מזהה לא תקין');
  return clean<{ id: number }>(idParamSchema, { id: String(action.targetId) }).id;
}

/** No injected repositories, own transactions, network calls or events. Preview rolls back
 * the exact same domain operation that a confirmed group commits. Core owns confirmation. */
export class BusinessActionAdapter implements AssistantActionAdapter {
  supports(kind: string): boolean { return SUPPORTED.has(kind); }

  async apply(m: EntityManager, action: AssistantAction, ctx: AssistantActionContext): Promise<AssistantActionResult> {
    if (!m.queryRunner?.isTransactionActive) throw new Error('active_transaction_required');
    if (ctx.ownerId !== currentUserId()) throw new UnauthorizedException('המשתמש אינו תואם לשיחה');
    if (!this.supports(action.kind)) throw new BadRequestException('פעולה עסקית לא נתמכת');
    const result = (title: string, data: Record<string, unknown>, refresh: string[], createdId?: number): AssistantActionResult =>
      ({ kind: action.kind, title, data, refresh, ...(createdId === undefined ? {} : { createdId }) });

    if (action.kind.startsWith('order.')||action.kind==='sale.create') {
      const service = SaleService.inTransaction(m);
      if (action.kind === 'sale.create' || action.kind === 'order.create' || action.kind === 'order.update') {
        const input = clean<CreateSaleInput | UpdateOrderInput>(action.kind !== 'order.update' ? createSaleSchema : updateOrderSchema, action.input);
        if (action.kind==='sale.create'?input.mode===SaleMode.PreOrder:input.mode!==SaleMode.PreOrder) throw new BadRequestException('פעולת הזמנה דורשת הזמנה מראש');
        const season = ensureOwned(await m.findOneBy(SeasonEntity, { id: input.seasonId, userId: ctx.ownerId }), 'העונה לא נמצאה');
        const customer = ensureOwned(await m.findOneBy(CustomerEntity, { id: input.customerId, userId: ctx.ownerId }), 'הלקוח לא נמצא');
        if (action.kind !== 'order.update') {
          const saved = await service.createInTransaction(new SaleTx(m), input);
          const lines = (await m.find(SaleEntity, { where: { id: In(saved.saleIds), userId: ctx.ownerId }, relations: { box: { product: true } }, order: { id: 'ASC' } })).map(r => ({ product: r.box.product.name, cartonId: r.boxId, quantity: r.quantity, unitPrice: r.overridePrice ?? r.box.product.basePrice, boxPrice: r.overrideBoxPrice ?? null }));
          return result(action.kind==='sale.create'?(input.mode===SaleMode.OnSpot?'מכירה במקום':'מכירה בהקפה'):'יצירת הזמנה', { season: season.name, customer: customer.name, mode:input.mode, status: input.status ?? 'active', paymentsUnchanged:true, ...(action.kind==='sale.create'?{inventoryUnitsRemoved:lines.reduce((n,l)=>n+l.quantity,0),customerBalanceIncrease:saved.result.total,newPayments:0}:{}), ...saved.result, lines }, ORDER_REFRESH, saved.saleIds[0]);
        }
        const saved = await service.update(target(action), input as UpdateOrderInput);
        const boxes = await m.find(BoxEntity, { where: { id: In(input.lines.map(l => l.boxId)), userId: ctx.ownerId }, relations: { product: true } });
        const lines = input.lines.map(l => { const box = boxes.find(b => b.id === l.boxId)!; return { product: box.product.name, cartonId: l.boxId, quantity: box.itemCount, unitPrice: l.overridePrice ?? box.product.basePrice, boxPrice: l.overrideBoxPrice ?? null }; });
        return result('עריכת הזמנה', { id: action.targetId, season: season.name, customer: customer.name, status: input.status, ...saved, lines }, ORDER_REFRESH);
      }
      const id = target(action);
      const row = ensureOwned(await m.findOne(SaleEntity, { where: { id, userId: ctx.ownerId }, relations: { customer: true } }), 'ההזמנה לא נמצאה');
      // The order namespace cannot silently cancel a completed on-the-spot sale.
      if (row.mode !== SaleMode.PreOrder) throw new BadRequestException('פעולה זו מיועדת להזמנה מראש');
      const before = await service.editData(id); // Same edit/delivery guard as the screen.
      if (action.kind === 'order.cancel') await service.cancelOrder(id);
      else if (action.kind === 'order.activate') await service.activateGroup(id);
      else await service.markGroupPickedUp(id);
      const title = action.kind === 'order.cancel' ? 'ביטול הזמנה' : action.kind === 'order.activate' ? 'הפעלת הזמנה' : 'סימון הזמנה כנאספה';
      return result(title, { id, seasonId: row.seasonId, customer: row.customer.name, cartons: before.input.lines.length, lines: before.inventory.map(b => ({ product: b.productName, boxId: b.boxId, quantity: b.itemCount })), paymentsUnchanged: true }, ORDER_REFRESH);
    }

    if (action.kind.startsWith('purchase.')) {
      const service = PurchaseService.inTransaction(m);
      if (action.kind === 'purchase.create' || action.kind === 'purchase.update') {
        const input = clean<CreatePurchaseInput | UpdatePurchaseInput>(action.kind === 'purchase.create' ? createPurchaseSchema : updatePurchaseSchema, action.input);
        if (!input.status) throw new BadRequestException('יש לבחור אם הרכישה טיוטה או פעילה לפני האישור');
        const saved = action.kind === 'purchase.create' ? await service.create(input) : await service.update(target(action), input as UpdatePurchaseInput);
        const season = ensureOwned(await m.findOneBy(SeasonEntity, { id: saved.seasonId, userId: ctx.ownerId }), 'העונה לא נמצאה');
        return result(action.kind === 'purchase.create' ? 'יצירת רכישה' : 'עריכת רכישה', {
          ...(action.kind === 'purchase.update' ? { id: saved.id } : {}), season: season.name, supplier: saved.supplierName,
          type: saved.type, status: saved.status, consignmentPercent: saved.consignmentPercent,
          lines: saved.lines.map(l => ({ productId: l.productId, productName: l.productName, boxCount: l.boxCount, itemsPerBox: l.itemsPerBox, unitCost: l.unitCost, boxPrice: l.boxPrice })),
          inventoryAndDebtUnchanged: true,
        }, PURCHASE_REFRESH, action.kind === 'purchase.create' ? saved.id : undefined);
      }
      const id = target(action);
      const p = ensureOwned(await m.findOne(PurchaseEntity, { where: { id, userId: ctx.ownerId }, relations: { supplier: true } }), 'הרכישה לא נמצאה');
      if (action.kind === 'purchase.remove') await service.remove(id);
      else await service.activate(id);
      return result(action.kind === 'purchase.remove' ? 'מחיקת רכישה לצמיתות, לא ניתן לשחזר' : 'הפעלת רכישה', { id, seasonId: p.seasonId, supplier: p.supplier.name, inventoryAndDebtUnchanged: true }, PURCHASE_REFRESH);
    }

    if (action.kind === 'payment.customer' || action.kind === 'payment.supplier') {
      const supplier = action.kind === 'payment.supplier';
      const input = clean<CreatePaymentInput | CreateSupplierPaymentInput>(supplier ? createSupplierPaymentSchema : createPaymentSchema, action.input);
      // Mirror the existing database constraint with a readable error, without
      // treating its scope as a newly approved business policy.
      if (input.dueDate != null && input.dueDate > input.paidAt + 7_776_000_000)
        throw new BadRequestException('כרגע האפליקציה תומכת בתאריך פירעון עד 90 יום מתאריך התשלום');
      const service = PaymentService.inTransaction(m);
      const saved = supplier ? await service.createSupplierPayment(input as CreateSupplierPaymentInput) : await service.create(input as CreatePaymentInput);
      const season = ensureOwned(await m.findOneBy(SeasonEntity, { id: input.seasonId, userId: ctx.ownerId }), 'העונה לא נמצאה');
      const party = supplier
        ? await m.findOneBy(SupplierEntity, { id: (input as CreateSupplierPaymentInput).supplierId, userId: ctx.ownerId })
        : await m.findOneBy(CustomerEntity, { id: (input as CreatePaymentInput).customerId, userId: ctx.ownerId });
      return result(supplier ? 'רישום תשלום לספק' : 'רישום תשלום מלקוח', { season: season.name, party: party!.name, direction: supplier ? 'to_supplier' : 'from_customer', method: input.method, amount: input.amount, paidAt: input.paidAt, dueDate: input.dueDate ?? null, appRecordOnly: true }, PAYMENT_REFRESH, saved.id);
    }

    if (action.kind === 'check.redeem') {
      const id = target(action);
      const payment = ensureOwned(await m.findOne(PaymentEntity, { where: { id, userId: ctx.ownerId }, relations: { customer: true, supplier: true, season: true } }), 'התשלום לא נמצא');
      await PaymentService.inTransaction(m).redeem(id);
      return result('סימון צ׳ק כנפרע', { id, season: payment.season?.name ?? null, party: payment.customer?.name ?? payment.supplier?.name, direction: payment.direction, amount: payment.amount, dueDate: payment.dueDate }, PAYMENT_REFRESH);
    }

    const input = clean<ApproveClosingInput>(approveClosingSchema, action.input);
    const service = ClosingService.inTransaction(m), proposal = await service.proposal(input.seasonId);
    const selected = new Set(input.boxIds);
    const saved = await service.approve(input);
    const keptCount = proposal.items.filter(item => selected.has(item.boxId) && item.action === 'keep').length;
    const createsNext = keptCount > 0 && !proposal.nextSeasonExists;
    return result((createsNext ? `סגירת מלאי עונה, תיווצר עונה חדשה לא פעילה "${proposal.nextSeasonName}"` : 'סגירת מלאי עונה') + '. הפעולה לכל קרטון נקבעת לפי כללי האפליקציה ולא ניתן לבטל', { season: proposal.seasonName, nextSeason: proposal.nextSeasonName, nextSeasonExists: proposal.nextSeasonExists, createsNextSeason: createsNext,
      items: proposal.items.filter(item => selected.has(item.boxId)), ...saved }, ['seasons', ...PURCHASE_REFRESH, 'products']);
  }
}
