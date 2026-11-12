import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Grade, Species } from '@seasonal-manager/shared-types';
import { ProductEntity, SupplierEntity } from '../../entities/entities';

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
      where: supplierId ? { categoryId, supplierId } : { categoryId },
      relations: { supplier: true },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  supplierExists(id: number) {
    return this.suppliers.exists({ where: { id } });
  }

  existsSame({ categoryId, supplierId, name, species, grade }: ProductIdentity) {
    return this.products.exists({ where: { categoryId, supplierId, name, species: species ?? IsNull(), grade: grade ?? IsNull() } });
  }

  create(record: Partial<ProductEntity>) {
    return this.products.save(this.products.create(record));
  }

  exists(id: number) {
    return this.products.existsBy({ id });
  }

  update(id: number, record: Partial<ProductEntity>) {
    return this.products.update({ id }, record);
  }

  findWithSupplier(id: number) {
    return this.products.findOneOrFail({ where: { id }, relations: { supplier: true } });
  }
}
