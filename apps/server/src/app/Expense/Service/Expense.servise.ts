import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ApproveCarryOverInput, CreateExpenseInput, DeletePreview, ExpenseCarryOverProposal, ExpenseReminder, ExpenseRow, UpdateExpenseInput, UpdateGoodsCostInput } from '@seasonal-manager/shared-types';
import { ExpenseDal } from '../Dal/Expense.dal';
import { addOneYearMs, goodsReceiptCost, toExpenseRow, toReminders, todayIsraelAnchor } from '../Helpers/Expense.helpers';
import { israelDayAnchor } from '../../Shared/Helpers/BusinessDate.helpers';

@Injectable()
export class ExpenseService {
  constructor(private readonly dal: ExpenseDal) {}

  async list(seasonId: number): Promise<ExpenseRow[]> {
    const [expenses, goods] = await Promise.all([this.dal.findBySeason(seasonId), this.dal.regularReceiptsWithBoxes(seasonId)]);
    const goodsRows: ExpenseRow[] = goods.map(({ receipt, itemCount, boxItemCounts }) => ({
      id: -receipt.id,
      seasonId,
      description: `סחורה מספק ${receipt.supplier.name}`,
      amount: goodsReceiptCost(boxItemCounts, receipt),
      spentAt: receipt.receivedAt,
      kind: 'goods',
      purchaseId: receipt.purchaseId ?? undefined,
      unitCost: receipt.unitCost ?? 0,
      boxPrice: receipt.boxPrice ?? null,
      itemCount,
      boxCount: boxItemCounts.length,
      notes: receipt.notes ?? null,
    }));
    return [...goodsRows, ...expenses.map(toExpenseRow)];
  }

  async create(input: CreateExpenseInput): Promise<ExpenseRow> {
    ensureOwned(await this.dal.findSeason(input.seasonId), 'העונה לא נמצאה');
    return toExpenseRow(await this.dal.create(input));
  }

  /** Only manual expenses are editable here. Goods expenses (negative ids) come from purchases and never reach this method. */
  async update(id: number, input: UpdateExpenseInput): Promise<ExpenseRow> {
    ensureOwned(await this.dal.exists(id), 'ההוצאה לא נמצאה');
    await this.dal.update(id, input);
    return toExpenseRow(await this.dal.findById(id));
  }

  /** Goods expenses are derived from the receipt price (per unit or per box, as bought), so they are edited through that same price basis of their source purchase line. */
  async updateGoodsCost(receiptId: number, input: UpdateGoodsCostInput): Promise<ExpenseRow> {
    const receipt = ensureOwned(await this.dal.goodsReceipt(receiptId), 'ההוצאה לא נמצאה');
    const perBox = receipt.boxPrice != null;
    if (perBox && input.boxPrice == null) throw new BadRequestException('הרכישה נקבעה במחיר לארגז. יש לעדכן מחיר לארגז');
    if (!perBox && input.unitCost == null) throw new BadRequestException('הרכישה נקבעה במחיר ליחידה. יש לעדכן עלות ליחידה');
    await this.dal.setGoodsCost(receipt, perBox ? { boxPrice: Math.round(input.boxPrice! * 100) / 100 } : { unitCost: Math.round(input.unitCost! * 100) / 100 });
    const row = (await this.list(receipt.seasonId)).find((r) => r.id === -receiptId);
    return ensureOwned(row, 'ההוצאה לא נמצאה');
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.exists(id), 'ההוצאה לא נמצאה');
    await this.dal.update(id, { notes });
  }

  async setGoodsNotes(receiptId: number, notes: string | null): Promise<void> {
    const receipt = ensureOwned(await this.dal.goodsReceipt(receiptId), 'ההוצאה לא נמצאה');
    await this.dal.setReceiptNotes(receipt.id, notes);
  }

  /** Only manual expenses are deletable. Goods expenses are derived from receipts and are never deleted here. */
  async deletePreview(id: number): Promise<DeletePreview> {
    const expense = ensureOwned(await this.dal.findById(id).catch(() => null), 'ההוצאה לא נמצאה');
    return { action: 'delete', info: [`ההוצאה "${expense.description}" תימחק לצמיתות והסיכום יתעדכן`] };
  }

  async remove(id: number): Promise<void> {
    ensureOwned(await this.dal.exists(id), 'ההוצאה לא נמצאה');
    await this.dal.deleteById(id);
  }

  async proposal(seasonId: number): Promise<ExpenseCarryOverProposal> {
    ensureOwned(await this.dal.findSeason(seasonId), 'העונה לא נמצאה');
    const previous = await this.dal.findPreviousSeason(seasonId);
    if (!previous) return { items: [] };
    const carried = new Set((await this.dal.findAlreadyCarried(seasonId)).map((e) => e.carriedFromId));
    const items = (await this.dal.findBySeason(previous.id))
      .filter((expense) => !carried.has(expense.id))
      .map((e) => ({ sourceId: e.id, description: e.description, amount: e.amount, spentAt: e.spentAt, proposedDate: addOneYearMs(israelDayAnchor(e.spentAt)) }));
    return { fromSeasonName: previous.name, items };
  }

  async approveCarryOver({ seasonId, sourceIds }: ApproveCarryOverInput): Promise<ExpenseRow[]> {
    const { items } = await this.proposal(seasonId);
    const allowed = new Map(items.map((item) => [item.sourceId, item]));
    const unknown = sourceIds.filter((id) => !allowed.has(id));
    if (unknown.length) throw new BadRequestException('חלק מההוצאות אינן מוצעות להעברה (לא מהעונה הקודמת או שכבר הועברו)');
    const created = await this.dal.createMany(
      sourceIds.map((id) => {
        const item = allowed.get(id)!;
        return { seasonId, description: item.description, amount: item.amount, spentAt: item.proposedDate, carriedFromId: id };
      }),
    );
    return created.map(toExpenseRow);
  }

  async reminders(seasonId: number): Promise<ExpenseReminder[]> {
    const previous = await this.dal.findPreviousSeason(seasonId);
    return previous ? toReminders(await this.dal.findBySeason(previous.id), todayIsraelAnchor()) : [];
  }
}
