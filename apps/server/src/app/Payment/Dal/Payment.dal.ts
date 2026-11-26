import { BOX_COST_SQL, LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import { CreatePaymentInput, CreateSupplierPaymentInput, PaymentDirection } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity, SupplierEntity, SeasonEntity, SaleEntity, BoxEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class PaymentDal {
  constructor(
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  static inTransaction(m: EntityManager): PaymentDal {
    if (!m.queryRunner?.isTransactionActive) throw new Error('active_transaction_required');
    const dal = new PaymentDal(m.getRepository(PaymentEntity), m.getRepository(CustomerEntity), m.getRepository(SupplierEntity));
    dal.transactionManager = m;
    return dal;
  }

  private transactionManager?: EntityManager;

  partyExists(id: number, supplier: boolean) { return supplier ? this.suppliers.existsBy({ id, userId: currentUserId() }) : this.customers.existsBy({ id, userId: currentUserId() }); }
  seasonExists(id: number) { return this.payments.manager.existsBy(SeasonEntity, { id, userId: currentUserId() }); }

  customerExists(id: number) {
    return this.customers.existsBy({ id, userId: currentUserId(), archivedAt: IsNull() });
  }

  supplierExists(id: number) {
    return this.suppliers.existsBy({ id, userId: currentUserId(), archivedAt: IsNull() });
  }

  async seasonCharges(partyId: number, supplier: boolean): Promise<{ seasonId: number; amount: number }[]> {
    const m = this.payments.manager;
    const sale = m.createQueryBuilder(SaleEntity, 'sale')
      .innerJoin('sale.box', 'box').innerJoin('box.product', 'product')
      .where("sale.userId = :uid AND sale.status != 'draft'", { uid: currentUserId() });
    let groups;
    if (!supplier) {
      groups = await sale.andWhere('sale.customerId = :id', { id: partyId })
        .select('sale.seasonId', 'seasonId').addSelect(`SUM(${LINE_AMOUNT_SQL})`, 'amount').groupBy('sale.seasonId').getRawMany();
    } else {
      const consignment = await sale.innerJoin('box.goodsReceipt', 'receipt')
        .andWhere("receipt.supplierId = :id AND receipt.type = 'consignment'", { id: partyId })
        .select('sale.seasonId', 'seasonId').addSelect(`SUM(${LINE_AMOUNT_SQL} * receipt.consignmentPercent / 100)`, 'amount')
        .groupBy('sale.seasonId').getRawMany();
      const regular = await m.createQueryBuilder(BoxEntity, 'box').innerJoin('box.goodsReceipt', 'receipt')
        .where("box.userId = :uid AND receipt.supplierId = :id AND receipt.type = 'regular'", { uid: currentUserId(), id: partyId })
        .select('receipt.seasonId', 'seasonId').addSelect(`SUM(${BOX_COST_SQL})`, 'amount').groupBy('receipt.seasonId').getRawMany();
      groups = [...consignment, ...regular];
    }
    return groups.map((g) => ({ seasonId: Number(g.seasonId), amount: Number(g.amount) }));
  }

  seasons() { return this.payments.manager.find(SeasonEntity, { where: { userId: currentUserId() }, order: { year: 'DESC', id: 'DESC' } }); }

  findAny(id: number) {
    return this.payments.findOne({ where: { id, userId: currentUserId() }, ...(this.transactionManager ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
  }

  setNotes(id: number, notes: string | null) {
    return this.payments.update({ id, userId: currentUserId() }, { notes });
  }

  createToSupplier(input: CreateSupplierPaymentInput) {
    return this.payments.save(this.payments.create({ ...input, userId: currentUserId(), direction: PaymentDirection.ToSupplier }));
  }

  findCustomerPayments(customerId?: number) {
    return this.payments.find({
      where: { direction: PaymentDirection.FromCustomer, userId: currentUserId(), ...(customerId ? { customerId } : {}) },
      relations: { season: true, customer: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
  }

  findAllPayments() {
    return this.payments.find({
      where: { userId: currentUserId() },
      relations: { season: true, customer: true, supplier: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
  }

  findCustomerPayment(id: number) {
    return this.payments.findOneBy({ id, userId: currentUserId(), direction: PaymentDirection.FromCustomer });
  }

  markRedeemed(id: number, redeemedAt: number) {
    return this.payments.update({ id, userId: currentUserId() }, { redeemedAt });
  }

  async createFromCustomer(input: CreatePaymentInput) {
    const saved = await this.payments.save(
      this.payments.create({ ...input, userId: currentUserId(), direction: PaymentDirection.FromCustomer, dueDate: input.dueDate ?? null }),
    );
    return this.payments.findOneOrFail({ where: { id: saved.id }, relations: { season: true, customer: true } });
  }
      }
