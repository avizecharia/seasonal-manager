import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class InventoryDal {
  constructor(
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
  ) {}

  async soldBoxIds(seasonId: number): Promise<Set<number>> {
    const sold = await this.sales.find({ where: { seasonId, userId: currentUserId(), status: Not(OrderStatus.Draft) }, select: { boxId: true } });
    return new Set(sold.map((sale) => sale.boxId));
  }

  findReservedBySeason(seasonId: number) {
    return this.sales.find({
      where: { seasonId, userId: currentUserId(), mode: SaleMode.PreOrder, pickedUp: false, status: OrderStatus.Active },
      relations: { box: { product: true } },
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

