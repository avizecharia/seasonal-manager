import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Grade, Species } from '@seasonal-manager/shared-types';
import { ProductEntity, SupplierEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

export interface ProductIdentity {
  categoryId: number;
  supplierId: number;
  name: string;
  species?: Species;
  grade?: Grade;
}

@Injectable()
export class ProductDal {
  constructor(
    @InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  findByCategory(categoryId: number, supplierId?: number) {
    return this.products.find({
      where: supplierId ? { categoryId, supplierId, userId: currentUserId() } : { categoryId, userId: currentUserId() },
      relations: { supplier: true },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  supplierExists(id: number) {
    return this.suppliers.exists({ where: { id, userId: currentUserId() } });
  }

  existsSame({ categoryId, supplierId, name, species, grade }: ProductIdentity) {
    return this.products.exists({ where: { userId: currentUserId(), categoryId, supplierId, name, species: species ?? IsNull(), grade: grade ?? IsNull() } });
  }

  create(record: Partial<ProductEntity>) {
    return this.products.save(this.products.create({ ...record, userId: currentUserId() }));
  }

  exists(id: number) {
    return this.products.existsBy({ id, userId: currentUserId() });
  }

  update(id: number, record: Partial<ProductEntity>) {
    return this.products.update({ id, userId: currentUserId() }, record);
  }

  findWithSupplier(id: number) {
    return this.products.findOneOrFail({ where: { id, userId: currentUserId() }, relations: { supplier: true } });
  }
}
