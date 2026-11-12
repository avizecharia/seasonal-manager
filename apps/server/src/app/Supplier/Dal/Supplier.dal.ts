import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GoodsType, PaymentDirection } from '@seasonal-manager/shared-types';
import { PaymentEntity, SaleEntity, SupplierEntity } from '../../entities/entities';
import { ConsignmentTotals, SupplierTotals, owedToSupplierSql } from '../Helpers/Supplier.helpers';

@Injectable()
export class SupplierDal {
  constructor(
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
  ) {}

  findAll() {
    return this.suppliers.find({ order: { name: 'ASC' }, select: { id: true, name: true, phone: true } });
  }

  async consignmentTotals(): Promise<ConsignmentTotals[]> {
    const lineAmount = 'sale.quantity * COALESCE(sale.overridePrice, product.basePrice)';
    const rows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('receipt.supplierId', 'supplierId')
      .addSelect(`SUM(${lineAmount})`, 'sold')
      .addSelect(`SUM(${owedToSupplierSql(lineAmount)})`, 'owed')
      .where('receipt.type = :type', { type: GoodsType.Consignment })
      .groupBy('receipt.supplierId')
      .getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), sold: Number(r.sold), owed: Number(r.owed) }));
  }

  async paymentsTotals(): Promise<SupplierTotals[]> {
    const rows = await this.payments
      .createQueryBuilder('payment')
      .select('payment.supplierId', 'supplierId')
      .addSelect('SUM(payment.amount)', 'total')
      .where('payment.direction = :direction', { direction: PaymentDirection.ToSupplier })
      .groupBy('payment.supplierId')
      .getRawMany();
    return rows.map((r) => ({ supplierId: Number(r.supplierId), total: Number(r.total) }));
  }
}
