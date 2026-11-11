import { CreateSaleInput, InventoryRow, SaleMode } from '@seasonal-manager/shared-types';

export interface SaleLineState {
  boxId: string;
  quantity: string;
  overridePrice: string;
}

export interface SaleFormState {
  seasonId: number;
  customerId: string;
  mode: SaleMode;
  lines: SaleLineState[];
}

export const emptySaleLine = (): SaleLineState => ({ boxId: '', quantity: '', overridePrice: '' });

const toNumberOrUndefined = (text: string) => (text.trim() === '' ? undefined : Number(text));

export function saleFormToInput({ seasonId, customerId, mode, lines }: SaleFormState): CreateSaleInput {
  return {
    seasonId,
    customerId: Number(customerId),
    mode,
    lines: lines.map((line) => ({
      boxId: Number(line.boxId),
      quantity: Number(line.quantity),
      overridePrice: toNumberOrUndefined(line.overridePrice),
    })),
  };
}

export const inventoryLabel = (row: InventoryRow) =>
  [row.productName, row.gradeLabel, `${row.itemCount} במלאי`, row.supplierName].filter(Boolean).join(' · ');

export function lineTotal(line: SaleLineState, rows: InventoryRow[]): number {
  const row = rows.find((r) => String(r.boxId) === line.boxId);
  const quantity = Number(line.quantity);
  if (!row || !Number.isFinite(quantity)) return 0;
  const price = toNumberOrUndefined(line.overridePrice) ?? row.unitPrice;
  return Number.isFinite(price) ? quantity * price : 0;
}

export const saleTotal = (lines: SaleLineState[], rows: InventoryRow[]) =>
  lines.reduce((sum, line) => sum + lineTotal(line, rows), 0);
