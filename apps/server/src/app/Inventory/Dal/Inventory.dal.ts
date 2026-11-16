import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { BoxEntity, PurchaseLineEntity, SaleEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class InventoryDal {
  constructor(
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(PurchaseLineEntity) private readonly purchaseLines: Repository<PurchaseLineEntity>,
  ) {}

  // Latest non-draft purchase cost per product in the season ("latest purchase wins").
  async latestPurchaseCosts(seasonId: number): Promise<Map<number, number>> {
    const rows: { productId: number; unitCost: string | number }[] = await this.purchaseLines.query(
      `SELECT DISTINCT ON (pl."productId") pl."productId", pl."unitCost"
       FROM "purchase_line" pl JOIN "purchase" p ON p.id = pl."purchaseId"
       WHERE p."seasonId" = $1 AND p."userId" = $2 AND pl."unitCost" IS NOT NULL AND p."status" != 'draft'
       ORDER BY pl."productId", p."createdAt" DESC, pl."id" DESC`,
      [seasonId, currentUserId()]
    );
    return new Map(rows.map((row) => [Number(row.productId), Number(row.unitCost)]));
  }

  async soldBoxIds(seasonId: number): Promise<Set<number>> {
    const sold = await this.sales.find({ where: { seasonId, userId: currentUserId(), status: Not(OrderStatus.Draft) }, select: { boxId: true } });
    return new Set(sold.map((sale) => sale.boxId));
  }

  findReservedBySeason(seasonId: number) {
    return this.sales.find({
      where: { seasonId, userId: currentUserId(), mode: SaleMode.PreOrder, pickedUp: false, status: OrderStatus.Active },
      relations: { box: { product: true, goodsReceipt: { supplier: true } } },
    });
  }

  findBySeason(seasonId: number) {
    return this.boxes.find({
      where: { seasonId, userId: currentUserId() },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
  }
}
