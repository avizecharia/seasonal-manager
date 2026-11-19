import { ProductAvailabilityRow, SeasonSummary } from '@seasonal-manager/shared-types';

/** Reads the totals of one season for one user, or null when that season is not the user's. */
export type SeasonSummaryFetcher = (userId: number, seasonId: number) => Promise<SeasonSummary | null>;

/** Reads the stock rows of one season for one user, or null when that season is not the user's. */
export type InventoryFetcher = (userId: number, seasonId: number) => Promise<ProductAvailabilityRow[] | null>;

export const SCOPE_LABEL = 'עונת בדיקה מדומה בלבד';

/** The exact numeric fields that may leave the server. Names, notes, ids and the unassigned-payments breakdown are not on the list. */
export const SEASON_SUMMARY_FIELDS = ['revenue', 'goodsCost', 'consignmentOwed', 'expenses', 'profit', 'spoilageLoss', 'paymentsReceived', 'paymentsDelivered'] as const;
export type SummaryField = (typeof SEASON_SUMMARY_FIELDS)[number];

export const INVENTORY_MAX_ROWS = 25;
export const INVENTORY_TEXT_MAX = 40;

/** A non-numeric field is shown as 0, as before. Only the allowlisted fields are copied. */
export function pickSummary(summary: SeasonSummary): Record<SummaryField, number> {
  const out = {} as Record<SummaryField, number>;
  for (const f of SEASON_SUMMARY_FIELDS) {
    const v = summary[f];
    out[f] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  return out;
}

/** Catalog text is data. It is trimmed, stripped of control characters and cut to a short length. */
export function cleanLabel(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, INVENTORY_TEXT_MAX);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export interface InventoryItem { product: string; species: string; grade: string; physical: number; reserved: number; available: number }
export interface InventoryView { totalRows: number; returnedRows: number; truncated: boolean; invalidRows: number; mismatchRows: number; items: InventoryItem[] }

/**
 * Allowlisted fields only: name, species, grade, physical, reserved, available. Supplier, ids and prices are never copied.
 * Rows with a non-numeric count are left out and counted. In this service physical = available + reserved; a row that breaks
 * that is kept and counted in mismatchRows. Negative numbers are passed on as they are.
 */
export function prepareInventory(rows: ProductAvailabilityRow[]): InventoryView {
  const valid: { id: number | undefined; r: ProductAvailabilityRow }[] = [];
  let invalidRows = 0;
  for (const r of rows) {
    if (r && isNum(r.physical) && isNum(r.reserved) && isNum(r.available)) valid.push({ id: r.productId, r });
    else invalidRows++;
  }
  valid.sort((a, b) => cleanLabel(a.r.productName).localeCompare(cleanLabel(b.r.productName), 'he') || (a.id ?? 0) - (b.id ?? 0));
  const shown = valid.slice(0, INVENTORY_MAX_ROWS);
  const mismatchRows = shown.filter(({ r }) => r.physical !== r.available + r.reserved).length;
  const items = shown.map(({ r }) => ({
    product: cleanLabel(r.productName),
    species: cleanLabel(r.speciesLabel),
    grade: cleanLabel(r.gradeLabel),
    physical: r.physical,
    reserved: r.reserved,
    available: r.available,
  }));
  return { totalRows: rows.length, returnedRows: items.length, truncated: valid.length > items.length, invalidRows, mismatchRows, items };
}
