import { CreatePurchaseInput, GoodsType, PurchaseRecord, PurchaseStatus } from '@seasonal-manager/shared-types';

export interface PurchaseLineFormState {
  productId: string;
  boxCount: string;
  itemsPerBox: string;
  unitCost: string;
  resetTick?: number;
}

export const emptyLine: PurchaseLineFormState = { productId: '', boxCount: '', itemsPerBox: '', unitCost: '' };

export interface PurchaseFormState {
  supplierId: string;
  type: '' | GoodsType;
  consignmentPercent: string;
  status: '' | PurchaseStatus.Draft | PurchaseStatus.Active;
  lines: PurchaseLineFormState[];
}

export const emptyPurchaseForm: PurchaseFormState = {
  supplierId: '', type: GoodsType.Regular, consignmentPercent: '', status: PurchaseStatus.Active, lines: [emptyLine],
};

export const purchaseLabel = (p: PurchaseRecord) => `רכישה #${p.id} - ${p.supplierName}`;

/** עלות כוללת משוערת של רכישה רגילה: סכום קרטונים x יחידות x עלות שורה */
export const purchaseRegularTotal = (p: PurchaseRecord): number =>
  Math.round(p.lines.reduce((sum, l) => sum + l.boxCount * l.itemsPerBox * (l.unitCost ?? 0), 0) * 100) / 100;

export const purchaseCostLabel = (p: PurchaseRecord): string =>
  p.type === GoodsType.Regular ? `₪${purchaseRegularTotal(p)} סה"כ` : `${p.consignmentPercent}%`;

export function purchaseFormToInput(seasonId: number, form: PurchaseFormState): CreatePurchaseInput {
  const consignment = form.type === GoodsType.Consignment;
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    type: consignment ? GoodsType.Consignment : GoodsType.Regular,
    ...(consignment ? { consignmentPercent: Number(form.consignmentPercent) } : {}),
    status: form.status || undefined,
    lines: form.lines
      .filter((l) => l.productId || l.boxCount || l.itemsPerBox || l.unitCost)
      .map((l) => ({
        productId: Number(l.productId),
        boxCount: Number(l.boxCount),
        itemsPerBox: Number(l.itemsPerBox),
        ...(consignment ? {} : { unitCost: l.unitCost === '' ? 0 : Number(l.unitCost) }),
      })),
  };
}
