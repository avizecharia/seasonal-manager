import { ensureOwned } from '../../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateSaleInput, CreatedSale, groupSaleRows, OrderStatus, SaleGroupRow, SaleMode, SaleRow } from '@seasonal-manager/shared-types';
import { SaleDal } from '../Dal/Sale.dal';
import { hasConflictingProductPrices, hasDuplicateBoxes, toCreatedSale, toSaleRecords, toSaleRow } from '../Helpers/Sale.helpers';

@Injectable()
export class SaleService {
  constructor(private readonly dal: SaleDal) {}

  async list(seasonId: number): Promise<SaleRow[]> {
    return (await this.dal.findBySeason(seasonId)).map(toSaleRow);
  }

  async listGroups(seasonId: number): Promise<SaleGroupRow[]> {
    return groupSaleRows((await this.list(seasonId)).filter((sale) => sale.status !== OrderStatus.Draft));
  }

  private async ensureOrder(id: number, modeMessage: string) {
    const sale = ensureOwned(await this.dal.findById(id), 'ההזמנה לא נמצאה');
    if (sale.mode !== SaleMode.PreOrder) throw new BadRequestException(modeMessage);
    return sale;
  }

  async markPickedUp(id: number): Promise<void> {
    const sale = await this.ensureOrder(id, 'רק הזמנה מראש אפשר לסמן כנאספה');
    if (sale.pickedUp) throw new BadRequestException('ההזמנה כבר סומנה כנאספה');
    if (sale.status === OrderStatus.Draft) throw new BadRequestException('אי אפשר לאסוף טיוטה - צריך להפעיל אותה קודם');
    await this.dal.markPickedUp(id);
  }

  async activateOrder(id: number): Promise<void> {
    const sale = await this.ensureOrder(id, 'רק הזמנה מראש יכולה להיות טיוטה');
    if (sale.status !== OrderStatus.Draft) throw new BadRequestException('ההזמנה כבר פעילה');
    await this.dal.transaction(async (tx) => {
      await tx.lockBoxes([sale.boxId]);
      if ((await tx.claimedBoxIds([sale.boxId], sale.id)).size) {
        throw new BadRequestException('הקרטון כבר נמכר או הוזמן - אי אפשר להפעיל את הטיוטה');
      }
      await tx.activate(id);
    });
  }

  async setGroupNotes(id: number, notes: string | null): Promise<void> {
    const sale = ensureOwned(await this.dal.findById(id), 'המכירה לא נמצאה');
    await this.dal.setGroupNotes(sale, notes);
  }

  async cancelOrder(id: number): Promise<void> {
    const sale = await this.ensureOrder(id, 'אפשר לבטל רק הזמנה מראש');
    if (sale.pickedUp) throw new BadRequestException('אי אפשר לבטל הזמנה שכבר נאספה');
    await this.dal.deleteById(id);
  }

  create(input: CreateSaleInput): Promise<CreatedSale> {
    if (hasDuplicateBoxes(input)) throw new BadRequestException('אותו קרטון מופיע ביותר משורה אחת');
    return this.dal.transaction(async (tx) => {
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

      await tx.saveSales(toSaleRecords(input, boxesById, new Date()));
      return toCreatedSale(input, boxesById);
    });
  }
}

