import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GoodsReceiptEntity, PurchaseEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class PurchaseDal {
  constructor(
    @InjectRepository(PurchaseEntity) private readonly purchases: Repository<PurchaseEntity>,
    @InjectRepository(GoodsReceiptEntity) private readonly receipts: Repository<GoodsReceiptEntity>,
  ) {}

  findBySeason(seasonId: number) {
    return this.purchases.find({ where: { seasonId, userId: currentUserId() }, relations: { supplier: true }, order: { id: 'DESC' } });
  }

  findById(id: number) {
    return this.purchases.findOne({ where: { id, userId: currentUserId() }, relations: { supplier: true } });
  }

  create(record: Partial<PurchaseEntity>) {
    return this.purchases.save({ ...record, userId: currentUserId() });
  }

  save(purchase: PurchaseEntity) {
    return this.purchases.save(purchase);
  }

  async receiptCounts(seasonId: number): Promise<Map<number, number>> {
    const rows = await this.receipts
      .createQueryBuilder('r')
      .select('r."purchaseId"', 'purchaseId')
      .addSelect('COUNT(*)', 'count')
      .where('r."seasonId" = :seasonId AND r."userId" = :userId', { seasonId, userId: currentUserId() })
      .groupBy('r."purchaseId"')
      .getRawMany<{ purchaseId: number; count: string }>();
    return new Map(rows.map((r) => [Number(r.purchaseId), Number(r.count)]));
  }
}
