import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxEntity, SaleEntity } from '../../entities/entities';

@Injectable()
export class InventoryDal {
  constructor(
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
  ) {}

  async soldBySeason(seasonId: number): Promise<Map<number, number>> {
    const rows = await this.sales
      .createQueryBuilder('sale')
      .select('sale.boxId', 'boxId')
      .addSelect('SUM(sale.quantity)', 'sold')
      .where('sale.seasonId = :seasonId', { seasonId })
      .groupBy('sale.boxId')
      .getRawMany();
    return new Map(rows.map((r) => [Number(r.boxId), Number(r.sold)]));
  }

  findBySeason(seasonId: number) {
    return this.boxes.find({
      where: { seasonId },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
  }
}
