import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CreateExpenseInput, GoodsType } from '@seasonal-manager/shared-types';
import { BoxEntity, ExpenseEntity, GoodsReceiptEntity, SeasonEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class ExpenseDal {
  constructor(
    @InjectRepository(ExpenseEntity) private readonly expenses: Repository<ExpenseEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
    @InjectRepository(GoodsReceiptEntity) private readonly receipts: Repository<GoodsReceiptEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
  ) {}

  async regularReceiptsWithBoxes(seasonId: number) {
    const receipts = await this.receipts.find({ where: { seasonId, userId: currentUserId(), type: GoodsType.Regular }, relations: { supplier: true } });
    const boxes = await this.boxes.find({ where: { seasonId, userId: currentUserId() }, select: { goodsReceiptId: true, itemCount: true } });
    return receipts.map((receipt) => ({ receipt, itemCount: boxes.filter((box) => box.goodsReceiptId === receipt.id).reduce((sum, box) => sum + box.itemCount, 0) }));
  }

  goodsReceipt(id: number) {
    return this.receipts.findOneBy({ id, userId: currentUserId(), type: GoodsType.Regular });
  }

  /** Updates the receipt cost (read by expenses, summary, supplier debt, closing) and the source purchase line (read by inventory) together. */
  setGoodsUnitCost(receipt: GoodsReceiptEntity, unitCost: number) {
    return this.receipts.manager.transaction(async (m) => {
      await m.update(GoodsReceiptEntity, { id: receipt.id, userId: currentUserId() }, { unitCost, boxPrice: null });
      if (receipt.purchaseId != null)
        await m.query(
          `UPDATE "purchase_line" SET "unitCost" = $1, "boxPrice" = NULL WHERE "purchaseId" = $2 AND "productId" IN (SELECT "productId" FROM "box" WHERE "goodsReceiptId" = $3)`,
          [unitCost, receipt.purchaseId, receipt.id],
        );
    });
  }

  findSeason(id: number) {
    return this.seasons.findOneBy({ id, userId: currentUserId() });
  }

  async findPreviousSeason(seasonId: number) {
    const current = await this.findSeason(seasonId);
    return current ? this.seasons.findOneBy({ categoryId: current.categoryId, year: current.year - 1, userId: currentUserId() }) : null;
  }

  findBySeason(seasonId: number) {
    return this.expenses.find({ where: { seasonId, userId: currentUserId() }, order: { spentAt: 'DESC', id: 'DESC' } });
  }

  findByIds(ids: number[]) {
    return this.expenses.find({ where: { id: In(ids), userId: currentUserId() }, order: { spentAt: 'ASC', id: 'ASC' } });
  }

  findAlreadyCarried(seasonId: number) {
    return this.expenses.find({ where: { seasonId, userId: currentUserId() }, select: { carriedFromId: true } });
  }

  exists(id: number) {
    return this.expenses.existsBy({ id, userId: currentUserId() });
  }

  findById(id: number) {
    return this.expenses.findOneByOrFail({ id, userId: currentUserId() });
  }

  deleteById(id: number) {
    return this.expenses.delete({ id, userId: currentUserId() });
  }

  setReceiptNotes(id: number, notes: string | null) {
    return this.receipts.update({ id, userId: currentUserId() }, { notes });
  }

  update(id: number, record: Partial<ExpenseEntity>) {
    return this.expenses.update({ id, userId: currentUserId() }, record);
  }

  create(input: CreateExpenseInput) {
    return this.expenses.save(this.expenses.create({ ...input, userId: currentUserId() }));
  }

  createMany(items: { seasonId: number; description: string; amount: number; spentAt: number; carriedFromId: number }[]) {
    return this.expenses.save(items.map((item) => this.expenses.create({ ...item, userId: currentUserId() })));
  }
}

