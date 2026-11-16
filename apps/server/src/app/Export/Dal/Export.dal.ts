import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxEntity, CancelledOrderEntity, CustomerEntity, ExpenseEntity, GoodsReceiptEntity, PaymentEntity, ProductCategoryEntity, ProductEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class ExportDal {
  constructor(
    @InjectRepository(ProductCategoryEntity) private readonly categories: Repository<ProductCategoryEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
    @InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>,
    @InjectRepository(GoodsReceiptEntity) private readonly goodsReceipts: Repository<GoodsReceiptEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(ExpenseEntity) private readonly expenses: Repository<ExpenseEntity>,
  ) {}

  all() {
    const byUser = { where: { userId: currentUserId() }, order: { id: 'ASC' as const } };
    return Promise.all([
      this.categories.find(byUser),
      this.seasons.find(byUser),
      this.suppliers.find(byUser),
      this.products.find(byUser),
      this.goodsReceipts.find(byUser),
      this.boxes.find(byUser),
      this.customers.find(byUser),
      this.sales.find(byUser),
      this.payments.find(byUser),
      this.expenses.find(byUser),
      this.sales.manager.getRepository(CancelledOrderEntity).find(byUser),
    ]).then(([categories, seasons, suppliers, products, goodsReceipts, boxes, customers, sales, payments, expenses, cancelledOrders]) => ({
      categories, seasons, suppliers, products, goodsReceipts, boxes, customers, sales, payments, expenses, cancelledOrders,
    }));
  }
}
