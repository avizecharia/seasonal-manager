import { CreateSaleInput, InventoryRow, SaleMode } from '@seasonal-manager/shared-types';

export interface SaleLineState {
  groupKey: string;
  quantity: string;
  overridePrice: string;
}

export interface SaleFormState {
  seasonId: number;
  customerId: string;
  mode: SaleMode;
  lines: SaleLineState[];
}

export interface StockGroup {
  key: string;
  row: InventoryRow;
  boxIds: number[];
}

export const emptySaleLine = (): SaleLineState => ({ groupKey: '', quantity: '1', overridePrice: '' });

const toNumberOrUndefined = (text: string) => (text.trim() === '' ? undefined : Number(text));

export const inventoryLabel = (row: InventoryRow) =>
  [row.productName, row.gradeLabel, `${row.itemCount} יחידות בקרטון`, row.supplierName].filter(Boolean).join(' · ');

export const stockGroupLabel = (group: StockGroup) => `${inventoryLabel(group.row)} · ${group.boxIds.length} קרטונים במלאי`;

const groupKeyOf = (row: InventoryRow) =>
  [row.productName, row.gradeLabel, row.itemCount, row.supplierName, row.unitPrice, row.goodsType].join('|');

export function groupInventory(rows: InventoryRow[]): StockGroup[] {
  const groups = new Map<string, StockGroup>();
  rows.forEach((row) => {
    const key = groupKeyOf(row);
    const group = groups.get(key) ?? { key, row, boxIds: [] };
    group.boxIds.push(row.boxId);
    groups.set(key, group);
  });
  return [...groups.values()];
}

export function mergeIdenticalLines(lines: SaleLineState[]): SaleLineState[] {
  const merged: SaleLineState[] = [];
  lines.forEach((line) => {
    const twin = line.groupKey && merged.find((m) => m.groupKey === line.groupKey && m.overridePrice.trim() === line.overridePrice.trim());
    if (twin) twin.quantity = String((Number(twin.quantity) || 0) + (Number(line.quantity) || 0));
    else merged.push({ ...line });
  });
  return merged;
}

const quantityOf = (line: SaleLineState) => Number(line.quantity);

export function quantityErrors(lines: SaleLineState[], groups: StockGroup[]): string[] {
  return lines.flatMap((line) => {
    const group = groups.find((g) => g.key === line.groupKey);
    if (!group) return [];
    const quantity = quantityOf(line);
    if (!Number.isInteger(quantity) || quantity < 1) return [`כמות קרטונים חייבת להיות מספר שלם מ-1: ${inventoryLabel(group.row)}`];
    if (quantity > group.boxIds.length) return [`במלאי רק ${group.boxIds.length} קרטונים: ${inventoryLabel(group.row)}`];
    return [];
  });
}

export function saleFormToInput({ seasonId, customerId, mode, lines }: SaleFormState, groups: StockGroup[]): CreateSaleInput {
  return {
    seasonId,
    customerId: Number(customerId),
    mode,
    lines: lines.flatMap((line) => {
      const group = groups.find((g) => g.key === line.groupKey);
      const count = Number.isInteger(quantityOf(line)) ? quantityOf(line) : 0;
      return (group?.boxIds ?? []).slice(0, count).map((boxId) => ({ boxId, overridePrice: toNumberOrUndefined(line.overridePrice) }));
    }),
  };
}

export function lineTotal(line: SaleLineState, groups: StockGroup[]): number {
  const group = groups.find((g) => g.key === line.groupKey);
  const quantity = quantityOf(line);
  if (!group || !Number.isInteger(quantity) || quantity < 1) return 0;
  const price = toNumberOrUndefined(line.overridePrice) ?? group.row.unitPrice;
  return Number.isFinite(price) ? quantity * group.row.itemCount * price : 0;
}

export const saleTotal = (lines: SaleLineState[], groups: StockGroup[]) =>
  lines.reduce((sum, line) => sum + lineTotal(line, groups), 0);
