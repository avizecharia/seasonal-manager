import { EntityManager } from 'typeorm';
import { toInventoryRows } from '../../../Inventory/Helpers/Inventory.helpers';
import { ensureOwned } from '../../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderEditData, UpdateOrderInput, CreateSaleInput, CreatedSale, groupSaleRows, OrderStatus, SaleGroupRow, SaleMode, SaleRow } from '@seasonal-manager/shared-types';
import { SaleDal, SaleTx } from '../Dal/Sale.dal';
import { hasConflictingProductPrices, hasDuplicateBoxes, negativeConsignmentProduct, toCreatedSale, toSaleRecords, toSaleRow } from '../Helpers/Sale.helpers';

@Injectable()
export class SaleService {
  constructor(private readonly dal: SaleDal) {}

  static inTransaction(m: EntityManager): SaleService {
    return new SaleService(SaleDal.inTransaction(m));
  }

  async list(seasonId: number): Promise<SaleRow[]> {
    const [active, cancelled] = await Promise.all([this.dal.findBySeason(seasonId), this.dal.cancelledRows(seasonId)]);
    return [...active.map(toSaleRow), ...cancelled].sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  }

  async listGroups(seasonId: number): Promise<SaleGroupRow[]> {
    return groupSaleRows((await this.list(seasonId)).filter((sale) => sale.status === OrderStatus.Active));
  }

  private async ensureOrder(id: number, modeMessage: string) {
    const sale = ensureOwned(await this.dal.findById(id), 'ההזמנה לא נמצאה');
    if (sale.mode !== SaleMode.PreOrder) throw new BadRequestException(modeMessage);
    return sale;
  }

  markPickedUp(id: number): Promise<void> { return this.markGroupPickedUp(id); }
  activateOrder(id: number): Promise<void> { return this.activateGroup(id); }

  /** Group actions run in one transaction over every row of the order, so a failure never leaves it half changed. */
  async markGroupPickedUp(id: number): Promise<void> {
    const sale = await this.ensureOrder(id, 'רק הזמנה מראש אפשר לסמן כנאספה');
    await this.dal.transaction(async (tx) => {
      const rows = await tx.findGroup(sale);
      if (rows.some((row) => row.status === OrderStatus.Draft)) throw new BadRequestException('אי אפשר לאסוף טיוטה - צריך להפעיל אותה קודם');
      const pending = rows.filter((row) => !row.pickedUp);
      if (!pending.length) throw new BadRequestException('ההזמנה כבר סומנה כנאספה');
      await tx.markManyPickedUp(pending.map((row) => row.id));
    });
  }

  async activateGroup(id: number): Promise<void> {
    const sale = await this.ensureOrder(id, 'רק הזמנה מראש יכולה להיות טיוטה');
    await this.dal.transaction(async (tx) => {
      const rows = await tx.findGroup(sale);
      const drafts = rows.filter((row) => row.status === OrderStatus.Draft);
      if (!drafts.length) throw new BadRequestException('ההזמנה כבר פעילה');
      const boxIds = drafts.map((row) => row.boxId);
      await tx.lockBoxes(boxIds);
      if ((await tx.claimedBoxIdsExcluding(boxIds, drafts.map((row) => row.id))).size) {
        throw new BadRequestException('קרטון כבר נמכר או הוזמן - אי אפשר להפעיל את הטיוטה');
      }
      await tx.activateMany(drafts.map((row) => row.id));
    });
  }

  async cancelGroup(id: number): Promise<void> {
    const sale = ensureOwned(await this.dal.findById(id), 'ההזמנה לא נמצאה');
    const immediate = sale.mode !== SaleMode.PreOrder;
    await this.dal.transaction(async (tx) => {
      const rows = await tx.findGroup(sale);
      if (immediate) {
        // A sale marked completed by mistake while the goods were not delivered: stock returns, payments stay untouched.
        const boxes = await tx.lockBoxes(rows.map((row) => row.boxId));
        if (boxes.some((box) => box.closedAs)) throw new BadRequestException('הקרטונים נסגרו בסגירת עונה, אי אפשר לבטל את המכירה');
      } else if (rows.some((row) => row.pickedUp)) throw new BadRequestException('אי אפשר לבטל הזמנה שכבר נאספה');
      if (!rows.length) throw new NotFoundException('ההזמנה לא נמצאה');
      await tx.archiveCancelled(rows);
    });
  }

  async setGroupNotes(id: number, notes: string | null): Promise<void> {
    const sale = ensureOwned(await this.dal.findById(id), 'המכירה לא נמצאה');
    await this.dal.transaction(async (tx) => { const rows = await tx.findGroup(sale); await tx.setNotes(rows.map((r) => r.id), notes); });
  }

  async cancelOrder(id: number): Promise<void> { await this.ensureOrder(id, 'אפשר לבטל רק הזמנה מראש'); return this.cancelGroup(id); }

  async editData(id: number): Promise<OrderEditData> {
    const rows = await this.dal.editRows(id); const first = ensureOwned(rows[0], 'ההזמנה לא נמצאה');
    if (rows.some((r) => r.mode !== SaleMode.PreOrder || r.pickedUp)) throw new BadRequestException('אפשר לערוך רק לפני מסירה');
    return { input: { seasonId: first.seasonId, customerId: first.customerId, mode: SaleMode.PreOrder, status: first.status as OrderStatus, expectedRevision: first.revision, lines: rows.map((r) => ({ boxId: r.boxId, overridePrice: r.overridePrice ?? undefined, overrideBoxPrice: r.overrideBoxPrice ?? undefined })) }, inventory: toInventoryRows(rows.map((r) => r.box), new Set()) };
  }

  async update(id: number, input: UpdateOrderInput): Promise<CreatedSale> {
    const sale = ensureOwned(await this.dal.findById(id), 'ההזמנה לא נמצאה');
    if (input.mode !== SaleMode.PreOrder) throw new BadRequestException('עריכה אינה מסירה. יש לסמן מסירה בנפרד');
    if (hasDuplicateBoxes(input)) throw new BadRequestException('אותו קרטון מופיע ביותר משורה אחת');
    return this.dal.transaction(async (tx) => {
      const rows = await tx.findGroup(sale);
      if (!rows.length) throw new NotFoundException('ההזמנה לא נמצאה');
      if (rows.some((r) => r.mode !== SaleMode.PreOrder || r.pickedUp)) throw new BadRequestException('אפשר לערוך רק הזמנה שטרם נמסרה');
      if (rows.some((r) => r.revision !== input.expectedRevision)) throw new ConflictException('ההזמנה השתנתה. יש לרענן ולנסות שוב');
      ensureOwned(await tx.seasonExists(input.seasonId), 'העונה לא נמצאה');
      ensureOwned(await tx.customerExists(input.customerId), 'הלקוח לא נמצא');
      const ids = [...new Set([...rows.map((r) => r.boxId), ...input.lines.map((r) => r.boxId)])].sort((a,b) => a-b);
      const boxes = new Map((await tx.lockBoxes(ids)).map((b) => [b.id, b]));
      const claimed = await tx.claimedBoxIdsExcluding(input.lines.map((r) => r.boxId), rows.map((r) => r.id));
      for (const l of input.lines) {
        const b = boxes.get(l.boxId);
        if (!b || b.closedAs || b.seasonId !== input.seasonId) throw new BadRequestException('הקרטון לא זמין בעונה שנבחרה');
        if (claimed.has(l.boxId)) throw new ConflictException('חלק מהמלאי כבר הוזמן. יש לרענן');
      }
      if (hasConflictingProductPrices(input, boxes)) throw new BadRequestException('אותו מוצר לא יכול להופיע במחירים שונים');
      const negativeInEdit = negativeConsignmentProduct(input, boxes);
      if (negativeInEdit) throw new BadRequestException(`מחיר שלילי אפשרי רק בסחורה רגילה, לא בקונסיגנציה: ${negativeInEdit}`);
      await tx.replaceGroup(rows, toSaleRecords(input, boxes, sale.createdAt));
      return toCreatedSale(input, boxes);
    });
  }

  create(input: CreateSaleInput): Promise<CreatedSale> {
    if (hasDuplicateBoxes(input)) throw new BadRequestException('אותו קרטון מופיע ביותר משורה אחת');
    return this.dal.transaction(async (tx) => (await this.createInTransaction(tx, input)).result);
  }

  /** Shared operation; caller owns the transaction. Ordinary create keeps its public response. */
  async createInTransaction(tx: SaleTx, input: CreateSaleInput) {
    if (hasDuplicateBoxes(input)) throw new BadRequestException('אותו קרטון מופיע ביותר משורה אחת');
    ensureOwned(await tx.seasonExists(input.seasonId), 'העונה לא נמצאה');
    ensureOwned(await tx.customerExists(input.customerId), 'הלקוח לא נמצא');

    const boxIds = input.lines.map((line) => line.boxId);
    const boxesById = new Map((await tx.lockBoxes(boxIds)).map((box) => [box.id, box]));
    const soldBoxIds = await tx.soldBoxIds(boxIds);

    for (const boxId of boxIds) {
      const box = boxesById.get(boxId);
      if (!box || box.seasonId !== input.seasonId) throw new NotFoundException(`קרטון ${boxId} לא נמצא במלאי העונה`);
      if (box.closedAs) throw new BadRequestException(`קרטון "${box.product.name}" הוצא מהמלאי בסגירת העונה`);
      if (soldBoxIds.has(boxId)) throw new BadRequestException(`קרטון "${box.product.name}" כבר נמכר או הוזמן`);
    }

    if (hasConflictingProductPrices(input, boxesById))
      throw new BadRequestException('אותו מוצר לא יכול להופיע במחירים שונים באותה עסקה - הגדל את הכמות בשורה הקיימת');
    const negativeConsignment = negativeConsignmentProduct(input, boxesById);
    if (negativeConsignment) throw new BadRequestException(`מחיר שלילי אפשרי רק בסחורה רגילה, לא בקונסיגנציה: ${negativeConsignment}`);

    const records = toSaleRecords(input, boxesById, Date.now());
    const inserted = await tx.saveSales(records);
    return { result: toCreatedSale(input, boxesById), transactionId: records[0]?.transactionId, saleIds: inserted.identifiers.map(row => row['id'] as number) };
  }
}
