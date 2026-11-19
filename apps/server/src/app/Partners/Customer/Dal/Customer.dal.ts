import { LINE_AMOUNT_SQL } from '../../../Shared/Helpers/SaleSql.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import { CreateCustomerInput, DeletePreview, DeleteResult } from '@seasonal-manager/shared-types';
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

  findAll(includeArchived = false) {
    return this.customers.find({
      where: { userId: currentUserId(), ...(includeArchived ? {} : { archivedAt: IsNull() }) },
      order: { name: 'ASC' },
    });
  }

  findById(id: number) {
    return this.customers.findOneBy({ id, userId: currentUserId() });
  }

  findByName(name: string) {
    return this.customers.findOneBy({ name, userId: currentUserId(), archivedAt: IsNull() });
  }

  findSeason(id: number) {
    return this.seasons.findOneBy({ id, userId: currentUserId() });
  }

  async findPreviousSeason(seasonId: number) {
    const current = await this.seasons.findOneBy({ id: seasonId, userId: currentUserId() });
    return current ? this.seasons.findOneBy({ categoryId: current.categoryId, year: current.year - 1, userId: currentUserId() }) : null;
  }

  update(id: number, record: Partial<CustomerEntity>) {
    if (record.name === undefined) return this.customers.update({ id, userId: currentUserId() }, record);
    return this.customers.manager.transaction(async m => {
      const userId = currentUserId();
      await m.query("SET LOCAL lock_timeout='5s'");
      await m.query('SELECT pg_advisory_xact_lock($1,-2147483647)', [userId]);
      const duplicate = await m.findOneBy(CustomerEntity, { userId, name: record.name, archivedAt: IsNull() });
      if (duplicate && duplicate.id !== id) throw new BadRequestException('לקוח בשם זה כבר קיים');
      return m.update(CustomerEntity, { id, userId }, record);
    });
  }

  restore(id: number) {
    return this.customers.update({ id, userId: currentUserId() }, { archivedAt: null });
  }

  /** Computes what deleting would do, so the user sees the real outcome before confirming. */
  async deletePreview(id: number): Promise<DeletePreview> {
    const [sales, payments] = await Promise.all([
      this.sales.countBy({ customerId: id, userId: currentUserId() }),
      this.payments.countBy({ customerId: id, userId: currentUserId() }),
    ]);
    const info: string[] = [];
    if (sales > 0) info.push(`מקושרות ${sales} מכירות`);
    if (payments > 0) info.push(`מקושרים ${payments} תשלומים`);
    return info.length
      ? { action: 'archive', info: [...info, 'ההיסטוריה תישמר והלקוח יוסתר מרשימות ובחירות חדשות'] }
      : { action: 'delete', info: ['אין מכירות או תשלומים מקושרים - הלקוח יימחק לצמיתות'] };
  }

  /** Re-evaluates the preview under a row lock so a concurrent new sale/payment switches the outcome to archive. */
  async deleteOrArchive(id: number): Promise<DeleteResult | null> {
    return this.customers.manager.transaction(async (m) => {
      const customer = await m.findOne(CustomerEntity, { where: { id, userId: currentUserId() }, lock: { mode: 'pessimistic_write' } });
      if (!customer) return null;
      const [sales, payments] = await Promise.all([
        m.count(SaleEntity, { where: { customerId: id, userId: currentUserId() } }),
        m.count(PaymentEntity, { where: { customerId: id, userId: currentUserId() } }),
      ]);
      if (sales > 0 || payments > 0) {
        await m.update(CustomerEntity, { id, userId: currentUserId() }, { archivedAt: Date.now() });
        return { archived: true };
      }
      await m.delete(CustomerEntity, { id, userId: currentUserId() });
      return { archived: false };
    });
  }

  findSales(customerId: number, seasonId: number) {
    return this.sales.find({
      where: { customerId, seasonId, userId: currentUserId(), status: Not('draft') },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  create(input: CreateCustomerInput) {
    return this.customers.manager.transaction(m => CustomerDal.createInTransaction(m, input));
  }

  static async createInTransaction(m: EntityManager, input: CreateCustomerInput) {
    const userId = currentUserId();
    await m.query("SET LOCAL lock_timeout='5s'");
    await m.query('SELECT pg_advisory_xact_lock($1,-2147483647)', [userId]);
    if (await m.exists(CustomerEntity, { where: { userId, name: input.name, archivedAt: IsNull() } }))
      throw new BadRequestException('לקוח בשם זה כבר קיים');
    return m.save(CustomerEntity, m.create(CustomerEntity, { userId, name: input.name, phone: input.phone ?? null, email: input.email ?? null, type: input.type ?? null }));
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

  /** Selected season split: delivered = picked up or sold on the spot (same rule as the order status), waiting = active and not yet delivered. */
  async seasonOrderTotals(customerId: number, seasonId: number): Promise<{ delivered: number; waiting: number }> {
    const delivered = 'sale.pickedUp = true OR sale.mode = \'on_spot\'';
    const row = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .where("sale.userId = :uid AND sale.customerId = :cid AND sale.seasonId = :sid AND sale.status != 'draft'", { uid: currentUserId(), cid: customerId, sid: seasonId })
      .select(`COALESCE(SUM(CASE WHEN ${delivered} THEN ${LINE_AMOUNT_SQL} ELSE 0 END), 0)`, 'delivered')
      .addSelect(`COALESCE(SUM(CASE WHEN ${delivered} THEN 0 ELSE ${LINE_AMOUNT_SQL} END), 0)`, 'waiting')
      .getRawOne();
    return { delivered: Number(row?.delivered ?? 0), waiting: Number(row?.waiting ?? 0) };
  }

  async paymentsTotals(today: number, scope: 'cleared' | 'pending'): Promise<CustomerTotals[]> {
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

