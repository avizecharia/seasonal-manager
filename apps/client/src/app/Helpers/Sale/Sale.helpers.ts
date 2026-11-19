import { CreateSaleInput, GoodsType, InventoryRow, OrderStatus, SaleGroupRow, SaleMode, groupRows } from '@seasonal-manager/shared-types';

export interface SaleLineState {
  groupKey: string;
  quantity: string;
  overridePrice: string;
  resetTick?: number;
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

export const emptySaleLine = (): SaleLineState => ({ groupKey: '', quantity: '1', overridePrice: '', resetTick: 0 });

const toNumberOrUndefined = (text: string) => (text.trim() === '' ? undefined : Number(text));

export const inventoryLabel = (row: InventoryRow) =>
  [row.productName, row.gradeLabel, `${row.itemCount} יחידות בקרטון`, row.supplierName].filter(Boolean).join(' · ');

export const stockGroupLabel = (group: StockGroup) => `${inventoryLabel(group.row)} · ${group.boxIds.length} קרטונים במלאי`;

const groupKeyOf = (row: InventoryRow) =>
  [row.productName, row.gradeLabel, row.itemCount, row.supplierName, row.unitPrice, row.goodsType].join('|');

export function groupInventory(rows: InventoryRow[]): StockGroup[] {
  return groupRows<InventoryRow, StockGroup>(rows, groupKeyOf, (row, key) => ({ key, row, boxIds: [] }), (group, row) => group.boxIds.push(row.boxId));
}

const quantityOf = (line: SaleLineState) => Number(line.quantity);

export function quantityErrors(lines: SaleLineState[], groups: StockGroup[]): string[] {
  return lines.flatMap((line) => {
    const group = groups.find((g) => g.key === line.groupKey);
    if (!group) return ['יש לבחור מחדש פריט זמין לעונה שנבחרה'];
    const quantity = quantityOf(line);
    if (!Number.isInteger(quantity) || quantity < 1) return [`כמות קרטונים חייבת להיות מספר שלם מ-1: ${inventoryLabel(group.row)}`];
    if (quantity > group.boxIds.length) return [`במלאי רק ${group.boxIds.length} קרטונים: ${inventoryLabel(group.row)}`];
    return [];
  });
}

export function negativeConsignmentErrors(lines: SaleLineState[], groups: StockGroup[]): string[] {
  return lines.flatMap((line) => {
    const group = groups.find((g) => g.key === line.groupKey);
    const price = toNumberOrUndefined(line.overridePrice);
    if (!group || price === undefined || price >= 0 || group.row.goodsType === GoodsType.Regular) return [];
    return [`מחיר שלילי אפשרי רק בסחורה רגילה, לא בקונסיגנציה: ${inventoryLabel(group.row)}`];
  });
}

export const lastCostOf = (line: SaleLineState, groups: StockGroup[]): number | null =>
  groups.find((g) => g.key === line.groupKey)?.row.lastPurchaseCost ?? null;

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

export type OrderGroupStatus = 'completed' | 'active' | 'draft' | 'cancelled';

/** בוצעו = immediate sales and collected orders; פעילות = open orders; טיוטות = unactivated orders. */
export const orderGroupStatus = (group: Pick<SaleGroupRow, 'mode' | 'status' | 'pickedUp'>): OrderGroupStatus => {
  if (group.status === OrderStatus.Cancelled) return 'cancelled';
  if (group.status === OrderStatus.Draft) return 'draft';
  return group.pickedUp || group.mode === SaleMode.OnSpot ? 'completed' : 'active';
};

export const ORDER_STATUS_LABELS: Record<OrderGroupStatus, string> = { completed: 'בוצעו', active: 'פעילות', draft: 'טיוטות', cancelled: 'מבוטלות' };
