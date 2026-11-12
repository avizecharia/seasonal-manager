import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Grade, Species } from '@seasonal-manager/shared-types';
import { ProductEntity, SaleEntity, SupplierEntity } from '../../entities/entities';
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
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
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

  async buyers(productId: number, seasonId: number): Promise<{ customerId: number; customerName: string; boxes: number; quantity: number; amount: number }[]> {
    const rows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('sale.customer', 'customer')
      .select('customer.id', 'customerId')
      .addSelect('customer.name', 'customerName')
      .addSelect('COUNT(sale.id)', 'boxes')
      .addSelect('SUM(sale.quantity)', 'quantity')
      .addSelect('SUM(sale.quantity * COALESCE(sale.overridePrice, product.basePrice))', 'amount')
      .where('product.id = :productId AND sale.seasonId = :seasonId AND sale.userId = :uid', { productId, seasonId, uid: currentUserId() })
      .groupBy('customer.id')
      .addGroupBy('customer.name')
      .orderBy('amount', 'DESC')
      .getRawMany();
    return rows.map((r) => ({ customerId: Number(r.customerId), customerName: r.customerName, boxes: Number(r.boxes), quantity: Number(r.quantity), amount: Number(r.amount) }));
  }

  findWithSupplier(id: number) {
    return this.products.findOneOrFail({ where: { id, userId: currentUserId() }, relations: { supplier: true } });
  }
}
