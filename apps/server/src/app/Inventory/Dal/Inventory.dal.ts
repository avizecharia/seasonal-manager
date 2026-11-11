import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxEntity } from '../../entities/entities';

@Injectable()
export class InventoryDal {
  constructor(@InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>) {}

  findBySeason(seasonId: number) {
    return this.boxes.find({
      where: { seasonId },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
  }
}
