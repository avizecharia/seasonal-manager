import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductEntity, SeasonEntity, SupplierEntity } from '../entities/entities';

/** DAL: גישה למסד לעונות, ספקים ומוצרים. אין כאן לוגיקה עסקית, רק שאילתות. */
@Injectable()
export class CatalogDal {
  constructor(
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
    @InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>,
  ) {}

  findSeasons() {
    return this.seasons.find({ order: { id: 'ASC' } });
  }

  findSeason(id: number) {
    return this.seasons.findOne({ where: { id } });
  }

  findSuppliers() {
    return this.suppliers.find({ order: { name: 'ASC' }, select: { id: true, name: true, phone: true } });
  }

  findProductsByCategory(categoryId: number) {
    return this.products.find({ where: { categoryId }, order: { id: 'ASC' } });
  }
}
