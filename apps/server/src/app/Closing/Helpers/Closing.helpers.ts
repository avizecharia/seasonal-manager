import { ClosingAction, ClosingItem, GRADE_LABELS, GoodsType, Moisture } from '@seasonal-manager/shared-types';
import { BoxEntity } from '../../entities/entities';

export const actionOf = (box: BoxEntity): ClosingAction => {
  if (box.goodsReceipt.type === GoodsType.Consignment) return ClosingAction.Discard;
  return box.product.moisture === Moisture.Dry ? ClosingAction.Keep : ClosingAction.Spoil;
};

const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export const toClosingItem = (box: BoxEntity): ClosingItem => {
  const action = actionOf(box);
  return {
    boxId: box.id,
    productName: box.product.name,
    gradeLabel: box.product.grade ? GRADE_LABELS[box.product.grade] : undefined,
    supplierName: box.goodsReceipt.supplier.name,
    itemCount: box.itemCount,
    goodsType: box.goodsReceipt.type,
    moisture: box.product.moisture,
    action,
    lossAmount: action === ClosingAction.Spoil ? roundToAgorot(box.itemCount * (box.goodsReceipt.unitCost ?? 0)) : 0,
  };
};

export const addOneYearToDate = (date: string) => `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;
