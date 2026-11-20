import { ClosingAction, ClosingItem, GoodsType, gradeLabel, boxCost } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';
import { addOneYearMs } from '../../Expense/Helpers/Expense.helpers';

export const actionOf = (box: BoxEntity): ClosingAction => {
  if (box.goodsReceipt.type === GoodsType.Consignment) return ClosingAction.Discard;
  return box.product.carryOver ? ClosingAction.Keep : ClosingAction.Spoil;
};

export const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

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
    lossAmount: action === ClosingAction.Spoil ? roundToAgorot(boxCost({ itemCount: box.itemCount, unitCost: box.goodsReceipt.unitCost, boxPrice: box.goodsReceipt.boxPrice })) : 0,
  };
};

/** Same anchored days one year later; 29 Feb becomes 28 Feb in a non-leap year. */
export const nextSeasonDates = (season: { startDate: number; endDate: number }) => ({
  startDate: addOneYearMs(season.startDate),
  endDate: addOneYearMs(season.endDate),
});
