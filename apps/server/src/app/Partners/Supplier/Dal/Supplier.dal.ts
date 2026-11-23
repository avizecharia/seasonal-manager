import { BOX_COST_SQL, LINE_AMOUNT_SQL } from '../../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CreateSupplierInput, DeletePreview, DeleteResult, GoodsType, PaymentDirection } from '@seasonal-manager/shared-types';
import { BoxEntity, GoodsReceiptEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SupplierEntity } from '../../../entities/entities';
import { ConsignmentTotals, SupplierTotals, owedToSupplierSql } from '../Helpers/Supplier.helpers';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';
import { buildDeletePreview, deleteOrArchiveEntity } from '../../../Shared/Helpers/Archive.helpers';

@Injectable()
export class SupplierDal {
  constructor(
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>,
    @InjectRepository(GoodsReceiptEntity) private readonly receipts: Repository<GoodsReceiptEntity>,
    @InjectRepository(PurchaseEntity) private readonly purchases: Repository<PurchaseEntity>,
  ) {}

  findAll(includeArchived = false) {
    return this.suppliers.find({
      where: { userId: currentUserId(), ...(includeArchived ? {} : { archivedAt: IsNull() }) },
      order: { name: 'ASC' },
      select: { id: true, name: true, phone: true, email: true, notes: true, archivedAt: true },
    });
  }

  findById(id: number) {
    return this.suppliers.findOneBy({ id, userId: currentUserId() });
  }

  findByName(name: string) {
    return this.suppliers.findOneBy({ name, userId: currentUserId(), archivedAt: IsNull() });
  }

  update(id: number, record: Partial<SupplierEntity>) {
    return this.suppliers.update({ id, userId: currentUserId() }, record);
  }

  restore(id: number) {
    return this.suppliers.update({ id, userId: currentUserId() }, { archivedAt: null });
  }

  /** Computes what deleting would do, so the user sees the real outcome before confirming. */
  async deletePreview(id: number): Promise<DeletePreview> {
    const [products, receipts, purchases, payments] = await Promise.all([
      this.products.countBy({ supplierId: id, userId: currentUserId() }),
      this.receipts.countBy({ supplierId: id, userId: currentUserId() }),
      this.purchases.countBy({ supplierId: id, userId: currentUserId() }),
      this.payments.countBy({ supplierId: id, userId: currentUserId() }),
    ]);
    return buildDeletePreview([
      { count: products, info: 'מקושרים {count} מוצרים' },
      { count: purchases, info: 'מקושרות {count} רכישות' },
      { count: receipts, info: 'מקושרות {count} קבלות סחורה' },
      { count: payments, info: 'מקושרים {count} תשלומים' },
    ], 'אין מוצרים, רכישות או תשלומים מקושרים - הספק יימחק לצמיתות', 'ההיסטוריה תישמר והספק יוסתר מרשימות ובחירות חדשות');
  }

  /** Re-evaluates the preview under a row lock so a concurrent new link switches the outcome to archive. */
  async deleteOrArchive(id: number): Promise<DeleteResult | null> {
    return this.suppliers.manager.transaction(async (m) => {
      return deleteOrArchiveEntity(m, SupplierEntity, id, currentUserId(), [
        { entity: ProductEntity, where: { supplierId: id } },
        { entity: GoodsReceiptEntity, where: { supplierId: id } },
        { entity: PurchaseEntity, where: { supplierId: id } },
        { entity: PaymentEntity, where: { supplierId: id } },
      ]);
    });
  }

  create(input: CreateSupplierInput) {
    return this.suppliers.save(this.suppliers.create({ userId: currentUserId(), name: input.name, phone: input.phone ?? null, email: input.email ?? null }));
  }

  async consignmentTotals(): Promise<ConsignmentTotals[]> {
    const rows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('receipt.supplierId', 'supplierId')
      .addSelect(`SUM(${LINE_AMOUNT_SQL})`, 'sold')
      .addSelect(`SUM(${owedToSupplierSql(LINE_AMOUNT_SQL)})`, 'owed')
      .where("receipt.type = :type AND sale.userId = :uid AND sale.status != 'draft'", { type: GoodsType.Consignment, uid: currentUserId() })
      .groupBy('receipt.supplierId')
      .getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), sold: Number(r.sold), owed: Number(r.owed) }));
  }

  async regularPurchaseTotals(): Promise<SupplierTotals[]> {
    const rows = await this.boxes.createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('receipt.supplierId', 'supplierId')
      .addSelect(`SUM(${BOX_COST_SQL})`, 'total')
      .where('box.userId = :uid AND receipt.type = :type', { uid: currentUserId(), type: GoodsType.Regular })
      .groupBy('receipt.supplierId').getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), total: Number(r.total) }));
  }

  async paymentsTotals(): Promise<SupplierTotals[]> {
    const rows = await this.payments
      .createQueryBuilder('payment')
      .select('payment.supplierId', 'supplierId')
      .addSelect('SUM(payment.amount)', 'total')
      .where('payment.direction = :direction AND payment.userId = :uid', { direction: PaymentDirection.ToSupplier, uid: currentUserId() })
      .groupBy('payment.supplierId')
      .getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), total: Number(r.total) }));
  }
}

