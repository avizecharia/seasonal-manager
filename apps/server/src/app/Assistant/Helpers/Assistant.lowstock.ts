import { formatNumber } from './Assistant.compose';
import { cleanLabel } from './Assistant.tools';

/**
 * Read-only low-stock summary for the assistant ("מה חסר במלאי?"). Server-rendered: the
 * provider never sees these values, only the [inventory.low-stock] marker in the stored
 * provider copy.
 *
 * Fetcher contract (the availability QUERY is owned by the publisher; this module owns the
 * read side - resolver, prepare, render): one row per product of the season that has at
 * least one box in that season, so never-stocked products are never eligible while
 * stocked-then-exhausted products are. availableBoxes is the count of sellable cartons;
 * threshold is the product's alert threshold in cartons (ProductEntity.alertThreshold):
 * a product is low when availableBoxes <= threshold (threshold 0 alerts only when sold out).
 */
export interface LowStockRow {
  productName: string;
  speciesLabel?: string | null;
  gradeLabel?: string | null;
  availableBoxes: number;
  threshold: number;
}

/** Reads the low-stock rows of one season for one user, or null when that season is not
 * the user's or the read failed. */
export type LowStockFetcher = (userId: number, seasonId: number) => Promise<LowStockRow[] | null>;

export const LOW_STOCK_MAX_ROWS = 25;

export interface LowStockView {
  totalRows: number;
  returnedRows: number;
  truncated: boolean;
  invalidRows: number;
  items: { product: string; kind: string; availableBoxes: number; threshold: number }[];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Allowlisted fields only: name, species/grade labels, available cartons, threshold. Ids,
 * suppliers and prices are never copied. Rows with non-numeric counts, a negative threshold,
 * or a row that is not actually low (contract violation) are left out and counted. */
export function prepareLowStock(rows: LowStockRow[]): LowStockView {
  const valid: LowStockView['items'] = [];
  let invalidRows = 0;
  for (const r of rows) {
    if (!r || !isNum(r.availableBoxes) || !isNum(r.threshold) || r.availableBoxes < 0 || !Number.isInteger(r.threshold) || r.threshold < 0 || r.availableBoxes > r.threshold) {
      invalidRows++;
      continue;
    }
    const product = cleanLabel(r.productName);
    const kind = [cleanLabel(r.speciesLabel), cleanLabel(r.gradeLabel)].filter(Boolean).join(' ');
    valid.push({ product, kind, availableBoxes: r.availableBoxes, threshold: r.threshold });
  }
  // Emptiest first, then name, so the most urgent line leads.
  valid.sort((a, b) => a.availableBoxes - b.availableBoxes || a.product.localeCompare(b.product, 'he'));
  const shown = valid.slice(0, LOW_STOCK_MAX_ROWS);
  return { totalRows: rows.length, returnedRows: shown.length, truncated: valid.length > shown.length, invalidRows, items: shown };
}

/** One answer serves "מה חסר במלאי?" and "מלאי נמוך": every low product with its carton count. */
export function renderLowStock(v: LowStockView, scopeLabel: string): string {
  if (v.items.length === 0) return `אין מוצרים במלאי נמוך (${scopeLabel}).`;
  const lines = v.items.map((r, i) => {
    const kind = r.kind ? ` (${r.kind})` : '';
    return `${i + 1}. ${r.product || 'ללא שם'}${kind}: זמין ${formatNumber(r.availableBoxes)} ארגזים (סף התראה: ${formatNumber(r.threshold)})`;
  });
  const notes: string[] = [];
  if (v.truncated) notes.push(`מוצגים ${v.returnedRows} מתוך ${v.totalRows} מוצרים.`);
  if (v.invalidRows > 0) notes.push(`${v.invalidRows} שורות הושמטו כי הנתונים בהן לא תקינים.`);
  return [`מלאי נמוך (${scopeLabel}):`, ...lines, ...notes].join('\n');
}
