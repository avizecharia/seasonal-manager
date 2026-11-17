import { SeasonSummary } from '@seasonal-manager/shared-types';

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
