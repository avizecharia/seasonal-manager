import { CreatePurchaseInput, GoodsType, PurchaseRecord, PurchaseStatus } from '@seasonal-manager/shared-types';

export const purchaseLabel = (p: PurchaseRecord) =>
  `${p.supplierName} - ${p.type === GoodsType.Regular ? 'קנייה רגילה' : 'קונסיגנציה'}`;

export const activePurchases = (purchases: PurchaseRecord[]) => purchases.filter((p) => p.status === PurchaseStatus.Active);

export interface PurchaseFormState {
  supplierId: string;
  type: GoodsType;
  percent: string;
  unitCost: string;
  status: PurchaseStatus;
}

export const emptyPurchaseForm: PurchaseFormState = { supplierId: '', type: GoodsType.Regular, percent: '', unitCost: '', status: PurchaseStatus.Active };

export function purchaseFormToInput(seasonId: number, form: PurchaseFormState): CreatePurchaseInput {
  const n = (s: string) => (s.trim() === '' ? undefined : Number(s));
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    type: form.type,
    consignmentPercent: form.type === GoodsType.Consignment ? n(form.percent) : undefined,
    unitCost: form.type === GoodsType.Regular ? n(form.unitCost) : undefined,
    status: form.status,
  };
}
