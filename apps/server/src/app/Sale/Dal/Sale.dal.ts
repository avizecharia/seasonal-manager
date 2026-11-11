import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { BoxEntity, CustomerEntity, SaleEntity, SeasonEntity } from '../../entities/entities';

export class SaleTx {
  constructor(private readonly m: EntityManager) {}

  seasonExists(id: number) {
    return this.m.exists(SeasonEntity, { where: { id } });
  }

  customerExists(id: number) {
    return this.m.exists(CustomerEntity, { where: { id } });
  }

  lockBoxes(ids: number[]) {
    return this.m.find(BoxEntity, { where: { id: In(ids) }, relations: { product: true }, lock: { mode: 'pessimistic_write', tables: ['box'] } });
  }

  async soldBoxIds(ids: number[]): Promise<Set<number>> {
    const sold = await this.m.find(SaleEntity, { where: { boxId: In(ids) }, select: { boxId: true } });
    return new Set(sold.map((sale) => sale.boxId));
  }

  saveSales(records: Partial<SaleEntity>[]) {
    return this.m.insert(SaleEntity, records);
  }
}

@Injectable()
export class SaleDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
  ) {}

  findById(id: number) {
    return this.sales.findOneBy({ id });
  }

  deleteById(id: number) {
    return this.sales.delete({ id });
  }

  markPickedUp(id: number) {
    return this.sales.update({ id }, { pickedUp: true });
  }

  findBySeason(seasonId: number) {
    return this.sales.find({
      where: { seasonId },
      relations: { customer: true, box: { product: true } },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  transaction<T>(work: (tx: SaleTx) => Promise<T>): Promise<T> {
    return this.ds.transaction((m) => work(new SaleTx(m)));
  }
}
