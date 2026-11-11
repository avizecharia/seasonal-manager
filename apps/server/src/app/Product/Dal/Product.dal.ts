import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductEntity } from '../../entities/entities';

@Injectable()
export class ProductDal {
  constructor(@InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>) {}

  findByCategory(categoryId: number) {
    return this.products.find({ where: { categoryId }, order: { id: 'ASC' } });
  }
}
