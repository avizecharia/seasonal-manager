import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { BoxEntity, GoodsReceiptEntity, ProductEntity, PurchaseEntity, PurchaseLineEntity, SaleEntity } from '../../../entities/entities';
import { chunk } from '../Helpers/Purchase.helpers';
import { currentUserId } from '../../../Shared/Tenant/Tenant.helpers';

const PURCHASE_RELATIONS = { supplier: true, lines: { product: true } } as const;

export class PurchaseTx {
  constructor(private readonly m: EntityManager) {}

  async lockPurchase(id: number) {
    const row = await this.m.findOne(PurchaseEntity, { where: { id, userId: currentUserId() }, lock: { mode: 'pessimistic_write' } });
    if (!row) return null;
    row.lines = await this.m.find(PurchaseLineEntity, { where: { purchaseId: id, userId: currentUserId() } });
    return row;
  }
  removeLine(id: number) { return this.m.delete(PurchaseLineEntity, { id, userId: currentUserId() }); }
  async replaceLines(purchaseId: number, lines: Partial<PurchaseLineEntity>[]) {
    await this.m.delete(PurchaseLineEntity, { purchaseId, userId: currentUserId() });
    for (const line of lines) await this.saveLine({ ...line, purchaseId });
  }

  saveReceipt(record: Partial<GoodsReceiptEntity>) {
    return this.m.save(GoodsReceiptEntity, { ...record, userId: currentUserId() });
  }

  saveLine(line: Partial<PurchaseLineEntity>) {
    return this.m.save(PurchaseLineEntity, { ...line, userId: currentUserId() });
  }

  savePurchase(purchase: PurchaseEntity) {
    purchase.revision = (purchase.revision ?? 0) + 1;
    const { lines: _lines, ...record } = purchase;
    return this.m.save(PurchaseEntity, record);
  }

  /** Boxes created by the arrival of one purchase line (a purchase has at most one line per product). */
  findArrivalBoxes(purchaseId: number, productId: number) {
    return this.m.createQueryBuilder(BoxEntity, 'box').innerJoinAndSelect('box.goodsReceipt', 'receipt')
      .where('box.productId = :productId AND box.userId = :uid AND receipt.purchaseId = :purchaseId', { productId, uid: currentUserId(), purchaseId })
      .orderBy('box.id', 'ASC').setLock('pessimistic_write', undefined, ['box']).getMany();
  }

  /** Sale/order rows (any status) that point at these boxes, with their customer. */
  findSalesOfBoxes(boxIds: number[]) {
    return boxIds.length ? this.m.find(SaleEntity, { where: { boxId: In(boxIds), userId: currentUserId() }, relations: { customer: true } }) : Promise.resolve([]);
  }

  async deleteArrival(boxes: BoxEntity[]) {
    const receiptIds = [...new Set(boxes.map((b) => b.goodsReceiptId))];
    if (boxes.length) await this.m.delete(BoxEntity, { id: In(boxes.map((b) => b.id)), userId: currentUserId() });
    if (receiptIds.length) await this.m.delete(GoodsReceiptEntity, { id: In(receiptIds), userId: currentUserId() });
  }

  deletePurchase(purchase: PurchaseEntity) {
    return this.m.remove(PurchaseEntity, purchase);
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

  /** Bind every read and write to the caller's transaction, without nested commits. */
  static inTransaction(m: EntityManager): PurchaseDal {
    if (!m.queryRunner?.isTransactionActive) throw new Error('active_transaction_required');
    const dal = new PurchaseDal(m.connection, m.getRepository(PurchaseEntity), m.getRepository(PurchaseLineEntity), m.getRepository(ProductEntity));
    dal.transactionManager = m;
    return dal;
  }

  private transactionManager?: EntityManager;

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
    if (this.transactionManager) return work(new PurchaseTx(this.transactionManager));
    return this.ds.transaction((m) => work(new PurchaseTx(m)));
  }
}
