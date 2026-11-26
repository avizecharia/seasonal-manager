import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { OrderStatus } from '@seasonal-manager/shared-types';
import { BoxEntity, CancelledOrderEntity, CustomerEntity, SaleEntity, SeasonEntity } from '../../../entities/entities';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';
import { toSaleRow } from '../Helpers/Sale.helpers';

export class SaleTx {
  constructor(private readonly m: EntityManager) {}

  seasonExists(id: number) {
    return this.m.exists(SeasonEntity, { where: { id, userId: currentUserId() } });
  }

  customerExists(id: number) {
    return this.m.exists(CustomerEntity, { where: { id, userId: currentUserId(), archivedAt: IsNull() } });
  }

  lockBoxes(ids: number[]) {
    return this.m.find(BoxEntity, { where: { id: In(ids), userId: currentUserId() }, relations: { product: true, goodsReceipt: true }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write', tables: ['box'] } });
  }

  async soldBoxIds(ids: number[]): Promise<Set<number>> {
    const sold = await this.m.find(SaleEntity, { where: { boxId: In(ids), userId: currentUserId(), status: Not(OrderStatus.Draft) }, select: { boxId: true } });
    return new Set(sold.map((sale) => sale.boxId));
  }

  async claimedBoxIds(ids: number[], excludeSaleId: number): Promise<Set<number>> {
    const claimed = await this.m.find(SaleEntity, { where: { boxId: In(ids), userId: currentUserId(), status: Not(OrderStatus.Draft), id: Not(excludeSaleId) }, select: { boxId: true } });
    return new Set(claimed.map((sale) => sale.boxId));
  }

  async activate(id: number) {
    await this.m.update(SaleEntity, { id, userId: currentUserId() }, { status: OrderStatus.Active, revision: () => 'revision + 1' });
  }

  async claimedBoxIdsExcluding(ids: number[], excludeSaleIds: number[]): Promise<Set<number>> {
    const claimed = await this.m.find(SaleEntity, { where: { boxId: In(ids), userId: currentUserId(), status: Not(OrderStatus.Draft), id: Not(In(excludeSaleIds)) }, select: { boxId: true } });
    return new Set(claimed.map((sale) => sale.boxId));
  }

  async activateMany(ids: number[]) {
    await this.m.update(SaleEntity, { id: In(ids), userId: currentUserId() }, { status: OrderStatus.Active, revision: () => 'revision + 1' });
  }

  async markManyPickedUp(ids: number[]) {
    await this.m.update(SaleEntity, { id: In(ids), userId: currentUserId() }, { pickedUp: true, revision: () => 'revision + 1' });
  }

  async archiveCancelled(rows: SaleEntity[]) {
    const ids = rows.map((row) => row.id);
    const snapshots = await this.m.find(SaleEntity, {
      where: { id: In(ids), userId: currentUserId() },
      relations: { customer: true, box: { product: true } }, order: { id: 'ASC' },
    });
    const cancelledAt = Date.now();
    await this.m.insert(CancelledOrderEntity, {
      userId: currentUserId(), transactionId: rows[0].transactionId,
      seasonId: rows[0].seasonId, customerId: rows[0].customerId, cancelledAt,
      rows: snapshots.map((row) => ({ ...toSaleRow(row), status: OrderStatus.Cancelled, cancelledAt })),
      originalRecords: rows.map((row) => ({ ...row })),
    });
    await this.m.delete(SaleEntity, { id: In(ids), userId: currentUserId() });
  }

  async findGroup(sale: SaleEntity) {
    // Serialize by immutable transaction identity before taking a fresh row snapshot.
    // A row-lock-only query can miss replacement rows inserted while it waited.
    await this.m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [sale.transactionId]);
    return this.m.find(SaleEntity, { where: { userId: currentUserId(), transactionId: sale.transactionId }, order: { id: 'ASC' }, lock: { mode: 'pessimistic_write' } });
  }

  setNotes(ids: number[], notes: string | null) { return this.m.update(SaleEntity, { id: In(ids), userId: currentUserId() }, { notes }); }

  async replaceGroup(rows: SaleEntity[], records: Partial<SaleEntity>[]) {
    // Keep one anchor ID so concurrent actions and open dialogs cannot target a recreated order.
    const anchor = rows[0];
    await this.m.delete(SaleEntity, { id: In(rows.slice(1).map((r) => r.id)), userId: currentUserId() });
    const revision = anchor.revision + 1;
    const fixed = records.map((r) => ({ ...r, transactionId: anchor.transactionId, createdAt: anchor.createdAt, notes: anchor.notes, revision, userId: currentUserId() }));
    await this.m.update(SaleEntity, { id: anchor.id, userId: currentUserId() }, fixed[0]);
    if (fixed.length > 1) await this.m.insert(SaleEntity, fixed.slice(1));
  }

  saveSales(records: Partial<SaleEntity>[]) {
    return this.m.insert(SaleEntity, records.map((record) => ({ ...record, userId: currentUserId() })));
  }
}

@Injectable()
export class SaleDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
  ) {}

  /** Bind every read and write to the caller's transaction, without nested commits. */
  static inTransaction(m: EntityManager): SaleDal {
    if (!m.queryRunner?.isTransactionActive) throw new Error('active_transaction_required');
    const dal = new SaleDal(m.connection, m.getRepository(SaleEntity));
    dal.transactionManager = m;
    return dal;
  }

  private transactionManager?: EntityManager;

  async editRows(id: number) {
    const sale = await this.findById(id);
    return sale ? this.sales.find({ where: { userId: currentUserId(), transactionId: sale.transactionId }, relations: { box: { product: true, goodsReceipt: { supplier: true } } }, order: { id: 'ASC' } }) : [];
  }

  findById(id: number) {
    return this.sales.findOneBy({ id, userId: currentUserId() });
  }

  deleteById(id: number) {
    return this.sales.delete({ id, userId: currentUserId() });
  }

  /** Notes apply to the whole transaction: every row that shares the group's customer, mode and timestamp. */
  setGroupNotes(sale: SaleEntity, notes: string | null) {
    return this.sales.update({ userId: currentUserId(), transactionId: sale.transactionId }, { notes });
  }

  markPickedUp(id: number) {
    return this.sales.update({ id, userId: currentUserId() }, { pickedUp: true, revision: () => 'revision + 1' });
  }

  async cancelledRows(seasonId: number) {
    const records = await this.sales.manager.getRepository(CancelledOrderEntity).find({
      where: { seasonId, userId: currentUserId() }, order: { cancelledAt: 'DESC', id: 'DESC' },
    });
    return records.flatMap((record) => record.rows);
  }

  findBySeason(seasonId: number) {
    return this.sales.find({
      where: { seasonId, userId: currentUserId() },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  transaction<T>(work: (tx: SaleTx) => Promise<T>): Promise<T> {
    if (this.transactionManager) return work(new SaleTx(this.transactionManager));
    return this.ds.transaction((m) => work(new SaleTx(m)));
  }
  }
