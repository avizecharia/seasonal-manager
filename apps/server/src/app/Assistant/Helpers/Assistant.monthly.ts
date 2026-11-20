import { money } from './Assistant.compose';

/** Month descriptor carried on a resolved request frame. explicitYear=false means the year was
 * derived from the selected season's range and must be re-derived when the season changes
 * (continuation like "ומה בעונה הקודמת?"). y=-1 is the unresolved sentinel; frames that leave
 * the resolver always carry a real year. */
export interface RequestMonth { m: number; y: number; explicitYear: boolean }

const MONTH_INDEX: Record<string, number> = {
  'ינואר': 1, 'פברואר': 2, 'מרץ': 3, 'אפריל': 4, 'מאי': 5, 'יוני': 6,
  'יולי': 7, 'אוגוסט': 8, 'ספטמבר': 9, 'אוקטובר': 10, 'נובמבר': 11, 'דצמבר': 12,
};

/** Current Israel wall month at nowMs. */
export const israelMonthOfMs = (nowMs: number): { y: number; m: number } => {
  const key = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  return { y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) };
};

const MONTH_RE = /^(?:ב|חודש |בחודש )?(ינואר|פברואר|מרץ|אפריל|מאי|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר)(?: (\d{4}))?(?: (.*))?$/u;

/** Parses "החודש" / "בספטמבר" / "ספטמבר 2026" plus an optional trailing season reference from the
 * words after a monthly-sales form. Returns null when the words are not a month request. */
export function parseMonthReference(rest: string, nowMs: number): { month: RequestMonth; rest: string } | null {
  const t = rest.trim();
  const thisMonth = /^(החודש|בחודש הזה)(?: (.*))?$/u.exec(t);
  if (thisMonth) {
    const { y, m } = israelMonthOfMs(nowMs);
    return { month: { m, y, explicitYear: true }, rest: (thisMonth[2] ?? '').trim() };
  }
  const match = MONTH_RE.exec(t);
  if (!match) return null;
  const m = MONTH_INDEX[match[1]];
  const tail = (match[3] ?? '').trim();
  if (match[2]) {
    const y = Number(match[2]);
    if (y < 1900 || y > 2199) return null;
    return { month: { m, y, explicitYear: true }, rest: tail };
  }
  return { month: { m, y: -1, explicitYear: false }, rest: tail };
}

/** Years whose month m intersects the season's Israel wall range. A normal 2-4 month season
 * yields exactly one; zero means the month is outside the season, two means a long season. */
export function yearsForMonth(season: { startDate: number; endDate: number }, m: number): number[] {
  const keyOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const startKey = keyOf(season.startDate);
  const endKey = keyOf(season.endDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startKey) || !/^\d{4}-\d{2}-\d{2}$/.test(endKey)) return [];
  const startAnchor = Date.parse(`${startKey}T00:00:00Z`);
  const endAnchor = Date.parse(`${endKey}T00:00:00Z`);
  const years: number[] = [];
  for (let y = Number(startKey.slice(0, 4)); y <= Number(endKey.slice(0, 4)); y += 1) {
    const first = monthAnchorOf(y, m);
    const next = m === 12 ? monthAnchorOf(y + 1, 1) : monthAnchorOf(y, m + 1);
    if (first <= endAnchor && next - 86_400_000 >= startAnchor) years.push(y);
  }
  return years;
}

/**
 * Read-only monthly-sales summary for the assistant. Server-rendered: the provider never sees
 * these values, only the [sales.monthly] marker in the stored provider copy.
 * Money amounts always come from the shared LINE_AMOUNT_SQL fragment (see the DAL); nothing here
 * recomputes a price. Rounding is display-only, matching renderSummary/renderInventory.
 */

/** One calendar month of sales inside one season. monthAnchor is the UTC ms of the month's
 * Israel wall-clock midnight, the same anchoring convention as Summary.dal.goodsLines. */
export interface MonthlySalesRow {
  monthAnchor: number;
  revenue: number;
  /** Distinct transactions (transactionId), so one multi-product sale counts once. */
  transactions: number;
}

/** Reads the monthly rows of one season for one user, or null when that season is not the user's
 * or the read failed. month: null = every month of the season; otherwise the month descriptor
 * resolved from the user's words ({ m: 1-12, y: full year }), already validated by the resolver. */
export type MonthlySalesFetcher = (
  userId: number,
  seasonId: number,
  month: { m: number; y: number } | null,
) => Promise<MonthlySalesRow[] | null>;

export const MONTH_NAMES_HE = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'] as const;

/** Anchor -> wall date: anchors are stored as Israel wall-midnight-as-UTC, so reading them back
 * as UTC recovers the exact wall calendar date without any timezone dependency. */
export const monthAnchorOf = (y: number, m: number) => Date.parse(`${y}-${String(m).padStart(2, '0')}-01T00:00:00Z`);
export const monthLabel = (anchor: number) => {
  const iso = new Date(anchor).toISOString();
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return m >= 1 && m <= 12 && Number.isSafeInteger(y) ? `${MONTH_NAMES_HE[m - 1]} ${y}` : '';
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

export interface MonthlySalesView {
  totalRows: number;
  invalidRows: number;
  rows: { anchor: number; label: string; revenue: number; transactions: number }[];
}

/** Allowlisted fields only: month, revenue, transaction count. Rows with a non-numeric value or an
 * unlabelable anchor are left out and counted, never shown as zero. */
export function prepareMonthlySales(rows: MonthlySalesRow[]): MonthlySalesView {
  const valid: MonthlySalesView['rows'] = [];
  let invalidRows = 0;
  for (const r of rows) {
    if (!r || !isNum(r.monthAnchor) || !isNum(r.revenue) || !isNum(r.transactions) || !Number.isInteger(r.transactions) || r.transactions < 0) {
      invalidRows++;
      continue;
    }
    const label = monthLabel(r.monthAnchor);
    if (!label) {
      invalidRows++;
      continue;
    }
    valid.push({ anchor: r.monthAnchor, label, revenue: roundToAgorot(r.revenue), transactions: r.transactions });
  }
  valid.sort((a, b) => a.anchor - b.anchor);
  return { totalRows: rows.length, invalidRows, rows: valid };
}

/** Single-month answer ("כמה מכרתי בספטמבר?"): uses the first prepared row, if any.
 * requestedLabel names the asked month so an empty answer still says which month it covers. */
export function renderMonthlySalesMonth(v: MonthlySalesView, requestedLabel: string, scopeLabel: string): string {
  if (v.rows.length === 0) return `לא נמצאו מכירות ב${requestedLabel} (${scopeLabel}).`;
  const r = v.rows[0];
  const notes = v.invalidRows > 0 ? [`${v.invalidRows} שורות הושמטו כי הנתונים בהן לא תקינים.`] : [];
  return [`מכירות ${r.label} (${scopeLabel}):`, `סכום: ${money(r.revenue)}`, `עסקאות: ${r.transactions}`, ...notes].join('\n');
}

/** Grouped answer ("מכירות לפי חודש"): one line per month of the season. */
export function renderMonthlySalesGrouped(v: MonthlySalesView, scopeLabel: string): string {
  if (v.rows.length === 0) return `לא נמצאו מכירות בעונה זו (${scopeLabel}).`;
  const lines = v.rows.map((r) => `${r.label}: ${money(r.revenue)} (${r.transactions} עסקאות)`);
  const notes: string[] = [];
  if (v.invalidRows > 0) notes.push(`${v.invalidRows} שורות הושמטו כי הנתונים בהן לא תקינים.`);
  return [`מכירות לפי חודש (${scopeLabel}):`, ...lines, ...notes].join('\n');
}
