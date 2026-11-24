import { EntityManager } from 'typeorm';
import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { CreatePaymentInput, PaymentMethod, CreateSupplierPaymentInput, DueCheck, PaymentRow, PartnerSeasonAccount } from '@seasonal-manager/shared-types';
import { PaymentDal } from '../Dal/Payment.dal';
import { nowMs, toDueChecks, toPaymentRow, todayIsraelAnchor } from '../Helpers/Payment.helpers';

@Injectable()
export class PaymentService {
  constructor(private readonly dal: PaymentDal) {}

  static inTransaction(m: EntityManager): PaymentService {
    return new PaymentService(PaymentDal.inTransaction(m));
  }

  async list(customerId?: number): Promise<PaymentRow[]> {
    const today = todayIsraelAnchor();
    const payments = customerId ? await this.dal.findCustomerPayments(customerId) : await this.dal.findAllPayments();
    return payments.map((payment) => toPaymentRow(payment, today));
  }

  async account(partyId: number, supplier: boolean): Promise<PartnerSeasonAccount> {
    ensureOwned(await this.dal.partyExists(partyId, supplier), 'החשבון לא נמצא');
    // Archived partners still own their account history.
    const [seasons, charges, allPayments] = await Promise.all([this.dal.seasons(), this.dal.seasonCharges(partyId, supplier), this.dal.findAllPayments()]);
    const payments = allPayments.filter((p) => supplier ? p.direction === 'to_supplier' && p.supplierId === partyId : p.direction === 'from_customer' && p.customerId === partyId);
    const round = (n: number) => Math.round(n * 100) / 100;
    const rows = [...seasons.map((s) => ({ id: s.id as number | null, name: `${s.name} (${s.year})` })), { id: null, name: 'ללא שיוך לעונה' }].map((s) => {
      const mine = payments.filter((p) => (p.seasonId ?? null) === s.id);
      const total = charges.filter((c) => c.seasonId === s.id).reduce((n, c) => n + c.amount, 0);
      const paid = mine.filter((p) => supplier || !p.dueDate || !!p.redeemedAt).reduce((n, p) => n + p.amount, 0);
      const pendingChecks = supplier ? 0 : mine.filter((p) => !!p.dueDate && !p.redeemedAt).reduce((n, p) => n + p.amount, 0);
      return { seasonId: s.id, seasonName: s.name, charges: round(total), paid: round(paid), pendingChecks: round(pendingChecks), balance: round(total - paid), payments: mine.map((p) => toPaymentRow(p, todayIsraelAnchor())) };
    }).filter((s) => s.charges !== 0 || s.payments.length > 0);
    return { balance: round(rows.reduce((n, s) => n + s.balance, 0)), seasons: rows };
  }

  async dueChecks(): Promise<DueCheck[]> {
    return toDueChecks(await this.dal.findAllPayments(), todayIsraelAnchor());
  }

  async createSupplierPayment(input: CreateSupplierPaymentInput): Promise<{ id: number }> {
    ensureOwned(await this.dal.seasonExists(input.seasonId), 'העונה לא נמצאה');
    ensureOwned(await this.dal.supplierExists(input.supplierId), 'הספק לא נמצא');
    const { id } = await this.dal.createToSupplier(input);
    return { id };
  }

  async redeem(id: number): Promise<void> {
    const payment = ensureOwned(await this.dal.findAny(id), 'התשלום לא נמצא');
    if (payment.method !== PaymentMethod.Check || !payment.dueDate) throw new BadRequestException('רק צ׳ק דחוי אפשר לסמן כנפרע');
    if (payment.redeemedAt) throw new ConflictException('הצ׳ק כבר סומן כנפרע');
    await this.dal.markRedeemed(id, nowMs());
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.findAny(id), 'התשלום לא נמצא');
    await this.dal.setNotes(id, notes);
  }

  async create(input: CreatePaymentInput): Promise<PaymentRow> {
    ensureOwned(await this.dal.seasonExists(input.seasonId), 'העונה לא נמצאה');
    ensureOwned(await this.dal.customerExists(input.customerId), 'הלקוח לא נמצא');
    return toPaymentRow(await this.dal.createFromCustomer(input), todayIsraelAnchor());
  }
}
