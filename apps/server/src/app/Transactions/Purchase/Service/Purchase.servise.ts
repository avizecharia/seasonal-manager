import { ensureOwned } from '../../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ArriveLineInput, CreatePurchaseInput, GoodsType, PurchaseLineInput, PurchaseLineStatus, PurchaseRecord, PurchaseStatus } from '@seasonal-manager/shared-types';
import { PurchaseDal, PurchaseTx } from '../Dal/Purchase.dal';
import { allLinesResolved, buildArrivalBoxes, toPurchaseRecord } from '../Helpers/Purchase.helpers';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { ProductEntity, PurchaseEntity, PurchaseLineEntity, SeasonEntity, SupplierEntity } from '../../../entities/entities';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class PurchaseService {
  constructor(
    private readonly dal: PurchaseDal,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  async list(seasonId: number): Promise<PurchaseRecord[]> {
    return (await this.dal.findBySeason(seasonId)).map(toPurchaseRecord);
  }

  async create(input: CreatePurchaseInput): Promise<PurchaseRecord> {
    const season = ensureOwned(await this.seasons.findOneBy({ id: input.seasonId, userId: currentUserId() }), 'העונה לא נמצאה');
    ensureOwned(await this.suppliers.exists({ where: { id: input.supplierId, userId: currentUserId(), archivedAt: IsNull() } }), 'הספק לא נמצא');
    await this.ensureProducts(season.categoryId, input.supplierId, input.lines.map((l) => l.productId));
    const active = input.status === PurchaseStatus.Active;
    const saved = await this.dal.transaction(async (tx) => {
      const purchase = await tx.savePurchase({
        seasonId: input.seasonId,
        supplierId: input.supplierId,
        type: input.type,
        consignmentPercent: input.type === GoodsType.Consignment ? input.consignmentPercent : null,
        status: active ? PurchaseStatus.Active : PurchaseStatus.Draft,
        activatedAt: active ? new Date() : null,
      } as PurchaseEntity);
      for (const line of input.lines)
        await tx.saveLine({
          purchaseId: purchase.id, productId: line.productId, boxCount: line.boxCount, itemsPerBox: line.itemsPerBox,
          unitCost: input.type === GoodsType.Regular ? line.unitCost ?? null : null,
        });
      return purchase;
    });
    return toPurchaseRecord((await this.dal.findById(saved.id))!);
  }

  async activate(id: number): Promise<void> {
    const purchase = await this.requirePurchase(id);
    if (purchase.status !== PurchaseStatus.Draft) throw new BadRequestException('אפשר להפעיל רק רכישה בסטטוס טיוטה');
    if (!purchase.lines?.length) throw new BadRequestException('אי אפשר להפעיל רכישה בלי שורות');
    purchase.status = PurchaseStatus.Active;
    purchase.activatedAt = new Date();
    await this.dal.save(purchase);
  }

  async addLine(id: number, input: PurchaseLineInput): Promise<void> {
    const purchase = await this.requirePurchase(id);
    if (purchase.status === PurchaseStatus.Fulfilled) throw new BadRequestException('אי אפשר להוסיף שורה לרכישה שהושלמה');
    if (purchase.lines?.some((l) => l.productId === input.productId)) throw new BadRequestException('המוצר כבר נמצא בשורה אחרת ברכישה');
    if (purchase.type === GoodsType.Consignment && input.unitCost != null) throw new BadRequestException('בקונסיגנציה אין מחיר קנייה');
    if (purchase.type === GoodsType.Regular && input.unitCost == null) throw new BadRequestException('חובה להזין מחיר קנייה ליחידה');
    const season = await this.seasons.findOneBy({ id: purchase.seasonId, userId: currentUserId() });
    await this.ensureProducts(season!.categoryId, purchase.supplierId, [input.productId]);
    await this.dal.createLine({
      purchaseId: purchase.id, productId: input.productId, boxCount: input.boxCount, itemsPerBox: input.itemsPerBox,
      unitCost: purchase.type === GoodsType.Regular ? input.unitCost ?? null : null,
    });
  }

  async removeLine(id: number, lineId: number): Promise<void> {
    const purchase = await this.requirePurchase(id);
    if (purchase.status !== PurchaseStatus.Draft) throw new BadRequestException('אפשר להסיר שורה רק מרכישה בטיוטה');
    const line = this.requireLine(purchase, lineId);
    await this.dal.removeLine(line);
  }

  arriveLine(id: number, lineId: number, input: ArriveLineInput): Promise<{ boxesCreated: number }> {
    return this.dal.transaction(async (tx) => {
      const purchase = await this.requirePurchase(id);
      if (purchase.status !== PurchaseStatus.Active) throw new BadRequestException('אפשר לסמן הגעה רק ברכישה פעילה');
      const line = this.requireLine(purchase, lineId);
      if (line.status !== PurchaseLineStatus.Pending) throw new BadRequestException('השורה כבר טופלה');
      const remaining = line.boxCount - line.arrivedBoxCount;
      if (input.boxCount > remaining) throw new BadRequestException(line.arrivedBoxCount ? `נותרו ${remaining} קרטונים להגעה - אי אפשר לסמן שהגיעו יותר` : `הוזמנו ${line.boxCount} קרטונים - אי אפשר לסמן שהגיעו יותר`);

      const receipt = await tx.saveReceipt({
        seasonId: purchase.seasonId,
        supplierId: purchase.supplierId,
        type: purchase.type,
        consignmentPercent: purchase.type === GoodsType.Consignment ? purchase.consignmentPercent ?? null : null,
        unitCost: purchase.type === GoodsType.Regular ? line.unitCost ?? null : null,
        receivedAt: today(),
        purchaseId: purchase.id,
      });
      await tx.insertBoxes(buildArrivalBoxes(purchase.seasonId, line, receipt.id, input.boxCount));
      line.arrivedBoxCount += input.boxCount;
      line.status = line.arrivedBoxCount >= line.boxCount ? PurchaseLineStatus.Arrived : PurchaseLineStatus.Pending;
      line.arrivedAt = today();
      await tx.saveLine(line);
      await this.fulfillIfResolved(purchase, tx);
      return { boxesCreated: input.boxCount };
    });
  }

  /**
   * Corrects a line marked as arrived by mistake: removes the cartons it created and returns the line to pending.
   * Blocked, naming the customers, while any sale/order points at those cartons or a carton was already closed out.
   */
  async undoArrival(id: number, lineId: number): Promise<void> {
    await this.dal.transaction(async (tx) => {
      const purchase = await this.requirePurchase(id);
      const line = this.requireLine(purchase, lineId);
      if (line.status !== PurchaseLineStatus.Arrived && line.arrivedBoxCount === 0) throw new BadRequestException('אפשר לבטל הגעה רק לשורה שסומנה כמגיעה');
      await this.assertArrivalUnused(tx, purchase, line);
      const boxes = await tx.findArrivalBoxes(purchase.id, line.productId);
      await tx.deleteArrival(boxes);
      line.status = PurchaseLineStatus.Pending;
      line.arrivedBoxCount = 0;
      line.arrivedAt = null;
      line.remainderClosedAt = null;
      await tx.saveLine(line);
      if (purchase.status === PurchaseStatus.Fulfilled) {
        purchase.status = PurchaseStatus.Active;
        purchase.fulfilledAt = null;
        await tx.savePurchase(purchase);
      }
    });
  }

  /** Deletes a mistaken purchase. Arrived lines must have their arrival undone first, so the stock impact is explicit. */
  async remove(id: number): Promise<void> {
    await this.dal.transaction(async (tx) => {
      const purchase = await this.requirePurchase(id);
      if (purchase.lines?.some((l) => l.status === PurchaseLineStatus.Arrived || l.arrivedBoxCount > 0)) throw new BadRequestException('יש בה סחורה שסומנה כמגיעה. בטל קודם את סימון ההגעה בכל שורה ואז מחק את הרכישה');
      await tx.deletePurchase(purchase);
    });
  }

  private async assertArrivalUnused(tx: PurchaseTx, purchase: PurchaseEntity, line: PurchaseLineEntity): Promise<void> {
    const boxes = await tx.findArrivalBoxes(purchase.id, line.productId);
    if (boxes.some((b) => b.closedAs)) throw new BadRequestException('חלק מהקרטונים כבר נסגרו בסגירת עונה, אי אפשר לבטל את ההגעה');
    const sales = await tx.findSalesOfBoxes(boxes.map((b) => b.id));
    if (sales.length) {
      const names = [...new Set(sales.map((s) => s.customer.name))].join(', ');
      throw new BadRequestException(`הקרטונים כבר משויכים להזמנות או מכירות של: ${names}. יש לתקן או למחוק אותן קודם`);
    }
  }

  async markLineNotArriving(id: number, lineId: number): Promise<void> {
    await this.dal.transaction(async (tx) => {
      const purchase = await this.requirePurchase(id);
      if (purchase.status !== PurchaseStatus.Active) throw new BadRequestException('אפשר לסמן שורה רק ברכישה פעילה');
      const line = this.requireLine(purchase, lineId);
      if (line.status !== PurchaseLineStatus.Pending) throw new BadRequestException('השורה כבר טופלה');
      // Part of the line already arrived: the user explicitly closes the rest. The line stays at the arrived quantity and the closure is recorded.
      if (line.arrivedBoxCount > 0) line.remainderClosedAt = today();
      line.status = line.arrivedBoxCount > 0 ? PurchaseLineStatus.Arrived : PurchaseLineStatus.NotArriving;
      await tx.saveLine(line);
      await this.fulfillIfResolved(purchase, tx);
    });
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    const purchase = await this.requirePurchase(id);
    purchase.notes = notes;
    await this.dal.save(purchase);
  }

  private async requirePurchase(id: number): Promise<PurchaseEntity> {
    const purchase = ensureOwned(await this.dal.findById(id), 'הרכישה לא נמצאה');
    return purchase;
  }

  private requireLine(purchase: PurchaseEntity, lineId: number): PurchaseLineEntity {
    const line = purchase.lines?.find((l) => l.id === lineId);
    if (!line) throw new NotFoundException('השורה לא נמצאה');
    return line;
  }

  private async fulfillIfResolved(purchase: PurchaseEntity, tx: PurchaseTx): Promise<void> {
    if (allLinesResolved(purchase.lines ?? [])) {
      purchase.status = PurchaseStatus.Fulfilled;
      purchase.fulfilledAt = new Date();
      await tx.savePurchase(purchase);
    }
  }

  private async ensureProducts(categoryId: number, supplierId: number, productIds: number[]): Promise<void> {
    const byId = new Map((await this.dal.findProducts(productIds)).map((p) => [p.id, p]));
    for (const pid of productIds) {
      const product = byId.get(pid);
      if (!product || product.archivedAt) throw new NotFoundException('המוצר לא נמצא');
      if (product.categoryId !== categoryId) throw new BadRequestException(`המוצר "${product.name}" לא שייך לקטגוריית העונה`);
      if (product.supplierId !== supplierId) throw new BadRequestException(`המוצר "${product.name}" שייך לספק אחר`);
    }
  }
}

