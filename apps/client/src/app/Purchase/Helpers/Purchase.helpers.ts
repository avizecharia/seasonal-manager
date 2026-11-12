import { CreatePurchaseInput, GoodsType, PurchaseRecord, PurchaseStatus } from '@seasonal-manager/shared-types';

export interface PurchaseLineFormState {
  productId: string;
  boxCount: string;
  itemsPerBox: string;
  resetTick?: number;
}

export const emptyLine: PurchaseLineFormState = { productId: '', boxCount: '', itemsPerBox: '' };

export interface PurchaseFormState {
  supplierId: string;
  type: '' | GoodsType;
  consignmentPercent: string;
  unitCost: string;
  status: '' | PurchaseStatus.Draft | PurchaseStatus.Active;
  lines: PurchaseLineFormState[];
}

export const emptyPurchaseForm: PurchaseFormState = {
  supplierId: '', type: GoodsType.Regular, consignmentPercent: '', unitCost: '', status: PurchaseStatus.Active, lines: [emptyLine],
};

export const purchaseLabel = (p: PurchaseRecord) => `רכישה #${p.id} - ${p.supplierName}`;

export function purchaseFormToInput(seasonId: number, form: PurchaseFormState): CreatePurchaseInput {
  const consignment = form.type === GoodsType.Consignment;
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    type: consignment ? GoodsType.Consignment : GoodsType.Regular,
    ...(consignment
      ? { consignmentPercent: Number(form.consignmentPercent) }
      : { unitCost: form.unitCost === '' ? 0 : Number(form.unitCost) }),
    status: form.status || undefined,
    lines: form.lines
      .filter((l) => l.productId || l.boxCount || l.itemsPerBox)
      .map((l) => ({
        productId: Number(l.productId),
        boxCount: Number(l.boxCount),
        itemsPerBox: Number(l.itemsPerBox),
      })),
  };
}
