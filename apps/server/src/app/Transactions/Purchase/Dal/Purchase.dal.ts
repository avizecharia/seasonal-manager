import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { BoxEntity, GoodsReceiptEntity, ProductEntity, PurchaseEntity, PurchaseLineEntity } from '../../../entities/entities';
import { chunk } from '../Helpers/Purchase.helpers';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

const PURCHASE_RELATIONS = { supplier: true, lines: { product: true } } as const;

export class PurchaseTx {
  constructor(private readonly m: EntityManager) {}

  saveReceipt(record: Partial<GoodsReceiptEntity>) {
    return this.m.save(GoodsReceiptEntity, { ...record, userId: currentUserId() });
  }

  saveLine(line: Partial<PurchaseLineEntity>) {
    return this.m.save(PurchaseLineEntity, { ...line, userId: currentUserId() });
  }

  savePurchase(purchase: PurchaseEntity) {
    return this.m.save(PurchaseEntity, purchase);
  }

  async insertBoxes(boxes: Partial<BoxEntity>[]) {
    for (const part of chunk(boxes)) await this.m.insert(BoxEntity, part.map((box) => ({ ...box, userId: currentUserId() })));
  }
}

@Injectable()
export class PurchaseDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(PurchaseEntity) private readonly purchases: Repository<PurchaseEntity>,
    @InjectRepository(PurchaseLineEntity) private readonly lines: Repository<PurchaseLineEntity>,
    @InjectRepository(ProductEntity) private readonly products: Repository<ProductEntity>,
  ) {}

  findBySeason(seasonId: number) {
    return this.purchases.find({
      where: { seasonId, userId: currentUserId() },
      relations: PURCHASE_RELATIONS,
      order: { id: 'DESC', lines: { id: 'ASC' } },
    });
  }

  findById(id: number) {
    return this.purchases.findOne({ where: { id, userId: currentUserId() }, relations: PURCHASE_RELATIONS, order: { lines: { id: 'ASC' } } });
  }

  findProducts(ids: number[]) {
    return this.products.find({ where: ids.map((id) => ({ id, userId: currentUserId() })) });
  }

  save(purchase: PurchaseEntity) {
    return this.purchases.save(purchase);
  }

  createLine(line: Partial<PurchaseLineEntity>) {
    return this.lines.save({ ...line, userId: currentUserId() });
  }

  removeLine(line: PurchaseLineEntity) {
    return this.lines.remove(line);
  }

  transaction<T>(work: (tx: PurchaseTx) => Promise<T>): Promise<T> {
    return this.ds.transaction((m) => work(new PurchaseTx(m)));
  }
}
