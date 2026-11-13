import { LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { ProductEntity, SaleEntity, SupplierEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

export interface ProductIdentity {
  categoryId: number;
  supplierId: number;
  name: string;
  species?: string;
  grade?: string;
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

  existsSame({ categoryId, supplierId, name, species, grade }: ProductIdentity, excludeId?: number) {
    return this.products.exists({
      where: { userId: currentUserId(), categoryId, supplierId, name, species: species ?? IsNull(), grade: grade ?? IsNull(), ...(excludeId ? { id: Not(excludeId) } : {}) },
    });
  }

  create(record: Partial<ProductEntity>) {
    return this.products.save(this.products.create({ ...record, userId: currentUserId() }));
  }

  exists(id: number) {
    return this.products.existsBy({ id, userId: currentUserId() });
  }

  /** Updates a product. A new base price never rewrites history: sales without their own price keep the old price. */
  async update(id: number, record: Partial<ProductEntity>, previousBasePrice?: number) {
    const userId = currentUserId();
    await this.products.manager.transaction(async (manager) => {
      if (record.basePrice !== undefined && previousBasePrice !== undefined && record.basePrice !== previousBasePrice) {
        await manager
          .createQueryBuilder()
          .update(SaleEntity)
          .set({ overridePrice: previousBasePrice })
          .where('"overridePrice" IS NULL AND "userId" = :userId AND "boxId" IN (SELECT id FROM box WHERE "productId" = :id AND "userId" = :userId)', { id, userId })
          .execute();
      }
      await manager.update(ProductEntity, { id, userId }, record);
    });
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
      .addSelect(`SUM(${LINE_AMOUNT_SQL})`, 'amount')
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

