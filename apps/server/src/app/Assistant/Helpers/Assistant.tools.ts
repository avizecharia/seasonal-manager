import { ProductAvailabilityRow, SeasonSummary } from '@seasonal-manager/shared-types';

/** Reads the totals of one season for one user, or null when that season is not the user's. */
export type SeasonSummaryFetcher = (userId: number, seasonId: number) => Promise<SeasonSummary | null>;

export const SEASON_SUMMARY_TOOL_NAME = 'season_summary';
export const SCOPE_LABEL = 'עונת בדיקה מדומה בלבד';

/** The only tool. It takes no arguments: the season and the user are fixed by the server, never by the model. */
export const SEASON_SUMMARY_TOOL = {
  type: 'function' as const,
  function: {
    name: SEASON_SUMMARY_TOOL_NAME,
    description: 'מחזיר סיכום מספרי של עונת הבדיקה המדומה הקבועה (הכנסות, עלות סחורה, חוב קונסיגנציה, הוצאות, רווח, הפסד מפחת ותשלומים). אין פרמטרים ואי אפשר לבחור עונה.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

/** The exact numeric fields that may leave the server. Names, notes, ids and the unassigned-payments breakdown are not on the list. */
export const SEASON_SUMMARY_FIELDS = ['revenue', 'goodsCost', 'consignmentOwed', 'expenses', 'profit', 'spoilageLoss', 'paymentsReceived', 'paymentsDelivered'] as const;

export function toToolResult(summary: SeasonSummary | null): string {
  if (!summary) return JSON.stringify({ error: 'unavailable', scope: SCOPE_LABEL });
  const out: Record<string, unknown> = { scope: SCOPE_LABEL, currency: 'ILS' };
  for (const f of SEASON_SUMMARY_FIELDS) {
    const v = summary[f];
    out[f] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  return JSON.stringify(out);
}

export interface ToolCall { id?: string; type?: string; function?: { name?: string; arguments?: string } }

/** A call is runnable only if it is exactly season_summary with no arguments. Anything else is refused without running. */
export function isRunnableCall(calls: ToolCall[] | undefined): calls is [ToolCall] {
  if (!calls || calls.length !== 1) return false;
  const fn = calls[0].function;
  if (fn?.name !== SEASON_SUMMARY_TOOL_NAME) return false;
  const args = (fn.arguments ?? '').trim();
  if (args === '' || args === '{}') return true;
  try { const p = JSON.parse(args); return p && typeof p === 'object' && Object.keys(p).length === 0; } catch { return false; }
}

/** Reads the stock rows of one season for one user, or null when that season is not the user's. */
export type InventoryFetcher = (userId: number, seasonId: number) => Promise<ProductAvailabilityRow[] | null>;

export const INVENTORY_TOOL_NAME = 'inventory_availability';
export const INVENTORY_MAX_ROWS = 25;
export const INVENTORY_TEXT_MAX = 40;

/** No arguments: the season and the user are fixed by the server, never by the model. */
export const INVENTORY_TOOL = {
  type: 'function' as const,
  function: {
    name: INVENTORY_TOOL_NAME,
    description: 'מחזיר את המלאי של עונת הבדיקה המדומה הקבועה לפי מוצר: שם, סוג ודרגה, כמות פיזית, שמורה וזמינה. אין פרמטרים ואי אפשר לבחור עונה. בלי ספקים ובלי מחירים.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

/** Catalog text is data. It is trimmed, stripped of control characters and cut to a short length before it reaches the model. */
export function cleanLabel(v: unknown): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, INVENTORY_TEXT_MAX);
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Allowlisted fields only: name, species, grade, physical, reserved, available. Supplier, ids and prices are never copied.
 * Rows with a non-numeric count are left out and counted. In this service physical = available + reserved; a row that breaks
 * that is kept and counted in mismatchRows. Negative numbers are passed on as they are.
 */
export function toInventoryResult(rows: ProductAvailabilityRow[] | null): string {
  if (!rows) return JSON.stringify({ error: 'unavailable', scope: SCOPE_LABEL });
  const valid: { id: number | undefined; r: ProductAvailabilityRow }[] = [];
  let invalidRows = 0;
  for (const r of rows) {
    if (r && isNum(r.physical) && isNum(r.reserved) && isNum(r.available)) valid.push({ id: r.productId, r });
    else invalidRows++;
  }
  valid.sort((a, b) => cleanLabel(a.r.productName).localeCompare(cleanLabel(b.r.productName), 'he') || (a.id ?? 0) - (b.id ?? 0));
  const shown = valid.slice(0, INVENTORY_MAX_ROWS);
  const mismatchRows = shown.filter(({ r }) => r.physical !== r.available + r.reserved).length;
  const items = shown.map(({ r }, i) => ({
    n: i + 1,
    product: cleanLabel(r.productName),
    species: cleanLabel(r.speciesLabel),
    grade: cleanLabel(r.gradeLabel),
    physical: r.physical,
    reserved: r.reserved,
    available: r.available,
  }));
  return JSON.stringify({ scope: SCOPE_LABEL, totalRows: rows.length, returnedRows: items.length, truncated: valid.length > items.length, invalidRows, mismatchRows, items });
}

export type RunnableTool = typeof SEASON_SUMMARY_TOOL_NAME | typeof INVENTORY_TOOL_NAME;

/** Exactly one call, to a known tool, with no arguments. Anything else is refused without running. */
export function runnableTool(calls: ToolCall[] | undefined): RunnableTool | null {
  if (!calls || calls.length !== 1) return null;
  const fn = calls[0].function;
  if (fn?.name !== SEASON_SUMMARY_TOOL_NAME && fn?.name !== INVENTORY_TOOL_NAME) return null;
  const args = (fn.arguments ?? '').trim();
  if (args === '' || args === '{}') return fn.name;
  try { const p = JSON.parse(args); return p && typeof p === 'object' && Object.keys(p).length === 0 ? fn.name : null; } catch { return null; }
}
