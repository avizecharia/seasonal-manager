import { LINE_AMOUNT_SQL } from '../../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Not, Repository } from 'typeorm';
import { CreateCustomerInput, CustomerType } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity, SaleEntity, SeasonEntity } from '../../../entities/entities';
import { CustomerTotals } from '../Helpers/Customer.helpers';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class CustomerDal {
  constructor(
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
  ) {}

  findAll() {
    return this.customers.find({ where: { userId: currentUserId() }, order: { name: 'ASC' } });
  }

  findById(id: number) {
    return this.customers.findOneBy({ id, userId: currentUserId() });
  }

  findByName(name: string) {
    return this.customers.findOneBy({ name, userId: currentUserId() });
  }

  findSeason(id: number) {
    return this.seasons.findOneBy({ id, userId: currentUserId() });
  }

  async findPreviousSeason(seasonId: number) {
    const current = await this.seasons.findOneBy({ id: seasonId, userId: currentUserId() });
    return current ? this.seasons.findOneBy({ categoryId: current.categoryId, year: current.year - 1, userId: currentUserId() }) : null;
  }

  update(id: number, type: CustomerType) {
    return this.customers.update({ id, userId: currentUserId() }, { type });
  }

  findSales(customerId: number, seasonId: number) {
    return this.sales.find({
      where: { customerId, seasonId, userId: currentUserId(), status: Not('draft') },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  create(input: CreateCustomerInput) {
    return this.customers.save(this.customers.create({ userId: currentUserId(), name: input.name, phone: input.phone ?? null, email: input.email ?? null, type: input.type ?? null }));
  }

  async salesTotals(): Promise<CustomerTotals[]> {
    const rows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .where("sale.userId = :uid AND sale.status != 'draft'", { uid: currentUserId() })
      .select('sale.customerId', 'customerId')
      .addSelect(`SUM(${LINE_AMOUNT_SQL})`, 'total')
      .groupBy('sale.customerId')
      .getRawMany();
    return rows.map((r) => ({ customerId: Number(r.customerId), total: Number(r.total) }));
  }

  async paymentsTotals(today: string, scope: 'cleared' | 'pending'): Promise<CustomerTotals[]> {
    const query = this.payments
      .createQueryBuilder('payment')
      .select('payment.customerId', 'customerId')
      .addSelect('SUM(payment.amount)', 'total')
      .where("payment.direction = 'from_customer' AND payment.userId = :uid", { uid: currentUserId() });
    if (scope === 'pending') query.andWhere('payment.dueDate IS NOT NULL AND payment.redeemedAt IS NULL');
    else query.andWhere('(payment.dueDate IS NULL OR payment.redeemedAt IS NOT NULL)');
    const rows = await query.groupBy('payment.customerId').getRawMany();
    return rows.map((r) => ({ customerId: Number(r.customerId), total: Number(r.total) }));
  }
}

