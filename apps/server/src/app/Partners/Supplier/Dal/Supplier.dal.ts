import { LINE_AMOUNT_SQL } from '../../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateSupplierInput, GoodsType, PaymentDirection } from '@seasonal-manager/shared-types';
import { BoxEntity, PaymentEntity, SaleEntity, SupplierEntity } from '../../../entities/entities';
import { ConsignmentTotals, SupplierTotals, owedToSupplierSql } from '../Helpers/Supplier.helpers';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class SupplierDal {
  constructor(
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
  ) {}

  findAll() {
    return this.suppliers.find({ where: { userId: currentUserId() }, order: { name: 'ASC' }, select: { id: true, name: true, phone: true, email: true } });
  }

  findByName(name: string) {
    return this.suppliers.findOneBy({ name, userId: currentUserId() });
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
      .where('receipt.type = :type AND sale.userId = :uid', { type: GoodsType.Consignment, uid: currentUserId() })
      .groupBy('receipt.supplierId')
      .getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), sold: Number(r.sold), owed: Number(r.owed) }));
  }

  async regularPurchaseTotals(): Promise<SupplierTotals[]> {
    const rows = await this.boxes.createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('receipt.supplierId', 'supplierId')
      .addSelect('SUM(box.itemCount * receipt.unitCost)', 'total')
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

