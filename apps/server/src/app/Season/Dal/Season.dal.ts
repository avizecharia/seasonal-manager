import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { ProductCategoryEntity, SeasonEntity } from '../../entities/entities';

@Injectable()
export class SeasonDal {
  constructor(
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(ProductCategoryEntity) private readonly categories: Repository<ProductCategoryEntity>,
  ) {}

  findCategory(id: number) {
    return this.categories.findOneBy({ id, userId: currentUserId() });
  }

  seasonExists(categoryId: number, year: number) {
    return this.seasons.existsBy({ categoryId, year, userId: currentUserId() });
  }

  create(record: Partial<SeasonEntity>) {
    return this.seasons.save(this.seasons.create({ ...record, userId: currentUserId() }));
  }

  findAll() {
    return this.seasons.find({ where: { userId: currentUserId() }, order: { id: 'ASC' } });
  }

  findById(id: number) {
    return this.seasons.findOne({ where: { id, userId: currentUserId() } });
  }
}
