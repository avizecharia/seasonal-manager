import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProductCategoryEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class CategoryDal {
  constructor(@InjectRepository(ProductCategoryEntity) private readonly categories: Repository<ProductCategoryEntity>) {}

  findAll() {
    return this.categories.find({ where: { userId: currentUserId() }, order: { id: 'ASC' } });
  }

  findByName(name: string) {
    return this.categories.findOneBy({ name, userId: currentUserId() });
  }

  create(name: string) {
    return this.categories.save(this.categories.create({ name, userId: currentUserId() }));
  }
}
