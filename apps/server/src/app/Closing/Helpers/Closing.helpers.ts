import { ClosingAction, ClosingItem, GoodsType, gradeLabel } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';
import { addOneYear } from '../../Expense/Helpers/Expense.helpers';

export const actionOf = (box: BoxEntity): ClosingAction => {
  if (box.goodsReceipt.type === GoodsType.Consignment) return ClosingAction.Discard;
  return box.product.carryOver ? ClosingAction.Keep : ClosingAction.Spoil;
};

const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export const toClosingItem = (box: BoxEntity): ClosingItem => {
  const action = actionOf(box);
  return {
    boxId: box.id,
    productName: box.product.name,
    gradeLabel: gradeLabel(box.product.grade),
    supplierName: box.goodsReceipt.supplier.name,
    itemCount: box.itemCount,
    goodsType: box.goodsReceipt.type,
    carryOver: box.product.carryOver,
    action,
    lossAmount: action === ClosingAction.Spoil ? roundToAgorot(box.itemCount * (box.goodsReceipt.unitCost ?? 0)) : 0,
  };
};

/** Same dates one year later; 29 Feb becomes 28 Feb in a non-leap year. */
export const nextSeasonDates = (season: { startDate: string; endDate: string }) => ({
  startDate: addOneYear(season.startDate),
  endDate: addOneYear(season.endDate),
});


