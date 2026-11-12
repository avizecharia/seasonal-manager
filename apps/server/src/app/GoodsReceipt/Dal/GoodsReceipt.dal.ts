import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { BoxEntity, GoodsReceiptEntity, ProductEntity, PurchaseEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';
import { chunk } from '../Helpers/GoodsReceipt.helpers';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

export class ReceiptTx {
  constructor(private readonly m: EntityManager) {}

  findSeason(id: number) {
    return this.m.findOne(SeasonEntity, { where: { id, userId: currentUserId() } });
  }

  findPurchase(id: number) {
    return this.m.findOne(PurchaseEntity, { where: { id, userId: currentUserId() } });
  }

  findProducts(ids: number[]) {
    return this.m.find(ProductEntity, { where: ids.map((id) => ({ id, userId: currentUserId() })) });
  }

  savePurchase(purchase: PurchaseEntity) {
    return this.m.save(PurchaseEntity, purchase);
  }

  saveReceipt(record: Partial<GoodsReceiptEntity>) {
    return this.m.save(GoodsReceiptEntity, { ...record, userId: currentUserId() });
  }

  async insertBoxes(boxes: Partial<BoxEntity>[]) {
    for (const part of chunk(boxes)) await this.m.insert(BoxEntity, part.map((box) => ({ ...box, userId: currentUserId() })));
  }
}

@Injectable()
export class GoodsReceiptDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(GoodsReceiptEntity) private readonly receipts: Repository<GoodsReceiptEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
  ) {}

  findBySeason(seasonId: number) {
    return this.receipts.find({ where: { seasonId, userId: currentUserId() }, relations: { supplier: true }, order: { receivedAt: 'DESC', id: 'DESC' } });
  }

  boxesBySeason(seasonId: number) {
    return this.boxes.find({ where: { seasonId, userId: currentUserId() }, relations: { product: true }, select: { id: true, goodsReceiptId: true, itemCount: true, product: { basePrice: true, name: true, grade: true } } });
  }

  transaction<T>(work: (tx: ReceiptTx) => Promise<T>): Promise<T> {
    return this.ds.transaction((m) => work(new ReceiptTx(m)));
  }
}

