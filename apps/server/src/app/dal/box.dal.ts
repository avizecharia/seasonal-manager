import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxEntity } from '../entities/entities';

/** DAL: קרטונים (מלאי). */
@Injectable()
export class BoxDal {
  constructor(@InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>) {}

  findBySeason(seasonId: number) {
    return this.boxes.find({
      where: { seasonId },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
  }
}
