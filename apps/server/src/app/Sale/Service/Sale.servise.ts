import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateSaleInput, CreatedSale, SaleRow } from '@seasonal-manager/shared-types';
import { SaleMode } from '@seasonal-manager/shared-types';
import { SaleDal } from '../Dal/Sale.dal';
import { mergeQuantitiesByBox, remainingOf, toCreatedSale, toSaleRecords, toSaleRow } from '../Helpers/Sale.helpers';

@Injectable()
export class SaleService {
  constructor(private readonly dal: SaleDal) {}

  async list(seasonId: number): Promise<SaleRow[]> {
    return (await this.dal.findBySeason(seasonId)).map(toSaleRow);
  }

  async markPickedUp(id: number): Promise<void> {
    const sale = await this.dal.findById(id);
    if (!sale) throw new NotFoundException('ההזמנה לא נמצאה');
    if (sale.mode !== SaleMode.PreOrder) throw new BadRequestException('רק הזמנה מראש אפשר לסמן כנאספה');
    if (sale.pickedUp) throw new BadRequestException('ההזמנה כבר סומנה כנאספה');
    await this.dal.markPickedUp(id);
  }

  create(input: CreateSaleInput): Promise<CreatedSale> {
    return this.dal.transaction(async (tx) => {
      if (!(await tx.seasonExists(input.seasonId))) throw new NotFoundException('העונה לא נמצאה');
      if (!(await tx.customerExists(input.customerId))) throw new NotFoundException('הלקוח לא נמצא');

      const requested = mergeQuantitiesByBox(input);
      const boxIds = [...requested.keys()];
      const boxes = await tx.lockBoxes(boxIds);
      const boxesById = new Map(boxes.map((box) => [box.id, box]));
      const sold = await tx.soldByBox(boxIds);

      for (const [boxId, quantity] of requested) {
        const box = boxesById.get(boxId);
        if (!box || box.seasonId !== input.seasonId) throw new NotFoundException(`פריט ${boxId} לא נמצא במלאי העונה`);
        if (quantity > remainingOf(box, sold.get(boxId) ?? 0)) {
          throw new BadRequestException(`אין מספיק במלאי עבור "${box.product.name}"`);
        }
      }

      await tx.saveSales(toSaleRecords(input, new Date()));
      return toCreatedSale(input, boxesById);
    });
  }
}
