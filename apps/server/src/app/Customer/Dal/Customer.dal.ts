import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateCustomerInput } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity, SaleEntity, SeasonEntity } from '../../entities/entities';
import { CustomerTotals } from '../Helpers/Customer.helpers';

@Injectable()
export class CustomerDal {
  constructor(
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
  ) {}

  findAll() {
    return this.customers.find({ order: { name: 'ASC' } });
  }

  findById(id: number) {
    return this.customers.findOneBy({ id });
  }

  async findPreviousSeason(seasonId: number) {
    const current = await this.seasons.findOneBy({ id: seasonId });
    return current ? this.seasons.findOneBy({ categoryId: current.categoryId, year: current.year - 1 }) : null;
  }

  findSales(customerId: number, seasonId: number) {
    return this.sales.find({
      where: { customerId, seasonId },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  create(input: CreateCustomerInput) {
    return this.customers.save(this.customers.create({ name: input.name, phone: input.phone ?? null }));
  }

  async salesTotals(): Promise<CustomerTotals[]> {
    const rows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .select('sale.customerId', 'customerId')
      .addSelect('SUM(sale.quantity * COALESCE(sale.overridePrice, product.basePrice))', 'total')
      .groupBy('sale.customerId')
      .getRawMany();
    return rows.map((r) => ({ customerId: Number(r.customerId), total: Number(r.total) }));
  }

  async paymentsTotals(today: string, scope: 'cleared' | 'pending'): Promise<CustomerTotals[]> {
    const query = this.payments
      .createQueryBuilder('payment')
      .select('payment.customerId', 'customerId')
      .addSelect('SUM(payment.amount)', 'total')
      .where("payment.direction = 'from_customer'");
    if (scope === 'pending') query.andWhere('payment.dueDate IS NOT NULL AND payment.redeemedAt IS NULL');
    else query.andWhere('(payment.dueDate IS NULL OR payment.redeemedAt IS NOT NULL)');
    const rows = await query.groupBy('payment.customerId').getRawMany();
    return rows.map((r) => ({ customerId: Number(r.customerId), total: Number(r.total) }));
  }
}
