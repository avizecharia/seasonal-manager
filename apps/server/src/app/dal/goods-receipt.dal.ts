import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { BoxEntity, GoodsReceiptEntity, ProductEntity, SeasonEntity, SupplierEntity } from '../entities/entities';
import { chunk } from '../helpers/receipt.helper';

/** פעולות המסד בתוך טרנזקציה אחת של קבלת סחורה. */
export class ReceiptTx {
  constructor(private readonly m: EntityManager) {}

  findSeason(id: number) {
    return this.m.findOne(SeasonEntity, { where: { id } });
  }

  supplierExists(id: number) {
    return this.m.exists(SupplierEntity, { where: { id } });
  }

  findProducts(ids: number[]) {
    return this.m.find(ProductEntity, { where: ids.map((id) => ({ id })) });
  }

  saveReceipt(record: Partial<GoodsReceiptEntity>) {
    return this.m.save(GoodsReceiptEntity, record);
  }

  async insertBoxes(boxes: Partial<BoxEntity>[]) {
    for (const part of chunk(boxes)) await this.m.insert(BoxEntity, part);
  }
}

/** DAL: מריץ פעולות קבלת סחורה בטרנזקציה (הכל או כלום). */
@Injectable()
export class GoodsReceiptDal {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  transaction<T>(work: (tx: ReceiptTx) => Promise<T>): Promise<T> {
    return this.ds.transaction((m) => work(new ReceiptTx(m)));
  }
}
