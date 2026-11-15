import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { OrderStatus } from '@seasonal-manager/shared-types';
import { BoxEntity, CustomerEntity, SaleEntity, SeasonEntity } from '../../../entities/entities';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

export class SaleTx {
  constructor(private readonly m: EntityManager) {}

  seasonExists(id: number) {
    return this.m.exists(SeasonEntity, { where: { id, userId: currentUserId() } });
  }

  customerExists(id: number) {
    return this.m.exists(CustomerEntity, { where: { id, userId: currentUserId(), archivedAt: IsNull() } });
  }

  lockBoxes(ids: number[]) {
    return this.m.find(BoxEntity, { where: { id: In(ids), userId: currentUserId() }, relations: { product: true }, lock: { mode: 'pessimistic_write', tables: ['box'] } });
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
    await this.m.update(SaleEntity, { id, userId: currentUserId() }, { status: OrderStatus.Active });
  }

  async claimedBoxIdsExcluding(ids: number[], excludeSaleIds: number[]): Promise<Set<number>> {
    const claimed = await this.m.find(SaleEntity, { where: { boxId: In(ids), userId: currentUserId(), status: Not(OrderStatus.Draft), id: Not(In(excludeSaleIds)) }, select: { boxId: true } });
    return new Set(claimed.map((sale) => sale.boxId));
  }

  async activateMany(ids: number[]) {
    await this.m.update(SaleEntity, { id: In(ids), userId: currentUserId() }, { status: OrderStatus.Active });
  }

  async markManyPickedUp(ids: number[]) {
    await this.m.update(SaleEntity, { id: In(ids), userId: currentUserId() }, { pickedUp: true });
  }

  async deleteMany(ids: number[]) {
    await this.m.delete(SaleEntity, { id: In(ids), userId: currentUserId() });
  }

  findGroup(sale: SaleEntity) {
    return this.m.find(SaleEntity, { where: { userId: currentUserId(), customerId: sale.customerId, mode: sale.mode, createdAt: sale.createdAt } });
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

  findById(id: number) {
    return this.sales.findOneBy({ id, userId: currentUserId() });
  }

  deleteById(id: number) {
    return this.sales.delete({ id, userId: currentUserId() });
  }

  /** Notes apply to the whole transaction: every row that shares the group's customer, mode and timestamp. */
  setGroupNotes(sale: SaleEntity, notes: string | null) {
    return this.sales.update({ userId: currentUserId(), customerId: sale.customerId, mode: sale.mode, createdAt: sale.createdAt }, { notes });
  }

  markPickedUp(id: number) {
    return this.sales.update({ id, userId: currentUserId() }, { pickedUp: true });
  }

  findBySeason(seasonId: number) {
    return this.sales.find({
      where: { seasonId, userId: currentUserId() },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  transaction<T>(work: (tx: SaleTx) => Promise<T>): Promise<T> {
    return this.ds.transaction((m) => work(new SaleTx(m)));
  }
}

