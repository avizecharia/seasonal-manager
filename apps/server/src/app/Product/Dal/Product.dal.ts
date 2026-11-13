import { LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { DeletePreview, DeleteResult } from '@seasonal-manager/shared-types';
import { BoxEntity, ProductEntity, PurchaseLineEntity, SaleEntity, SupplierEntity } from '../../entities/entities';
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
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(PurchaseLineEntity) private readonly purchaseLines: Repository<PurchaseLineEntity>,
  ) {}

  findByCategory(categoryId: number, supplierId?: number, includeArchived = false) {
    const archived = includeArchived ? {} : { archivedAt: IsNull() };
    return this.products.find({
      where: supplierId ? { categoryId, supplierId, userId: currentUserId(), ...archived } : { categoryId, userId: currentUserId(), ...archived },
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

  findById(id: number) {
    return this.products.findOneBy({ id, userId: currentUserId() });
  }

  restore(id: number) {
    return this.products.update({ id, userId: currentUserId() }, { archivedAt: null });
  }

  setNotes(id: number, notes: string | null) {
    return this.products.update({ id, userId: currentUserId() }, { notes });
  }

  /** Computes what deleting would do, so the user sees the real outcome before confirming. */
  async deletePreview(id: number): Promise<DeletePreview> {
    const [boxes, lines] = await Promise.all([
      this.boxes.countBy({ productId: id, userId: currentUserId() }),
      this.purchaseLines.countBy({ productId: id, userId: currentUserId() }),
    ]);
    const info: string[] = [];
    if (boxes > 0) info.push(`מקושרים ${boxes} קרטונים במלאי ובמכירות`);
    if (lines > 0) info.push(`מקושרות ${lines} שורות רכישה`);
    return info.length
      ? { action: 'archive', info: [...info, 'ההיסטוריה תישמר והמוצר יוסתר מרשימות ובחירות חדשות'] }
      : { action: 'delete', info: ['אין מלאי, מכירות או רכישות מקושרות - המוצר יימחק לצמיתות'] };
  }

  /** Re-evaluates the preview under a row lock so a concurrent new box/line switches the outcome to archive. */
  async deleteOrArchive(id: number): Promise<DeleteResult | null> {
    return this.products.manager.transaction(async (m) => {
      const product = await m.findOne(ProductEntity, { where: { id, userId: currentUserId() }, lock: { mode: 'pessimistic_write' } });
      if (!product) return null;
      const [boxes, lines] = await Promise.all([
        m.count(BoxEntity, { where: { productId: id, userId: currentUserId() } }),
        m.count(PurchaseLineEntity, { where: { productId: id, userId: currentUserId() } }),
      ]);
      if (boxes + lines > 0) {
        await m.update(ProductEntity, { id, userId: currentUserId() }, { archivedAt: new Date() });
        return { archived: true };
      }
      await m.delete(ProductEntity, { id, userId: currentUserId() });
      return { archived: false };
    });
  }

  /** Updates a product. A new base price never rewrites history: sales without their own price keep the old price. */
  async update(id: number, record: Partial<ProductEntity>, previousBasePrice?: number) {
    const userId = currentUserId();
    await this.products.manager.transaction(async (manager) => {
      if (record.basePrice !== undefined && previousBasePrice !== undefined && record.basePrice !== previousBasePrice) {
        await manager.query(
          `UPDATE "sale" SET "overridePrice" = $1 WHERE "overridePrice" IS NULL AND "userId" = $2 AND "boxId" IN (SELECT b."id" FROM "box" b WHERE b."productId" = $3 AND b."userId" = $2)`,
          [previousBasePrice, userId, id],
        );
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

