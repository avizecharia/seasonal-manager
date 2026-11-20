import { CustomerWithBalance } from '@seasonal-manager/shared-types';
import { cleanLabel } from './Assistant.tools';
import { money } from './Assistant.compose';

/**
 * Read-only "who owes me money" summary for the assistant. Reuses CustomerService.listWithBalances
 * untouched: balance = all-seasons non-draft sales minus payments received and redeemed checks;
 * unredeemed postdated checks stay separate, exactly as on the customers screen. Nothing here
 * recomputes a balance. Names and amounts are server-rendered; the provider only sees the
 * [debts.customers] marker.
 */

/** Reads the user's customers with their all-seasons balances, or null when the read failed. */
export type CustomerDebtFetcher = (userId: number) => Promise<CustomerWithBalance[] | null>;

export const DEBT_MAX_ROWS = 25;

export interface CustomerDebtView {
  totalDebtors: number;
  returnedRows: number;
  truncated: boolean;
  invalidRows: number;
  totalDebt: number;
  items: { name: string; balance: number; pendingChecks: number }[];
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const roundToAgorot = (amount: number) => Math.round(amount * 100) / 100;

/** Allowlisted fields only: name, balance, pendingChecks. Phone, email, notes, type and ids are
 * never copied. Only positive balances are debts; rows with a non-numeric balance are left out
 * and counted. Archived customers never arrive: the fetcher contract is listWithBalances(false). */
export function prepareCustomerDebts(rows: CustomerWithBalance[]): CustomerDebtView {
  const debtors: { name: string; balance: number; pendingChecks: number }[] = [];
  let invalidRows = 0;
  for (const r of rows) {
    if (!r || !isNum(r.balance)) {
      invalidRows++;
      continue;
    }
    const balance = roundToAgorot(r.balance);
    if (balance <= 0) continue;
    debtors.push({ name: cleanLabel(r.name), balance, pendingChecks: isNum(r.pendingChecks) ? roundToAgorot(r.pendingChecks) : 0 });
  }
  debtors.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'he'));
  const totalDebt = roundToAgorot(debtors.reduce((sum, d) => sum + d.balance, 0));
  const shown = debtors.slice(0, DEBT_MAX_ROWS);
  return { totalDebtors: debtors.length, returnedRows: shown.length, truncated: debtors.length > shown.length, invalidRows, totalDebt, items: shown };
}

/** One answer serves both "כמה חייבים לי?" (the total) and "מי חייב לי כסף?" (the rows).
 * Wording mirrors the app: "יתרת כל העונות", "חוב", "צ'קים דחויים שטרם נפרעו". */
export function renderCustomerDebts(v: CustomerDebtView, scopeLabel: string): string {
  if (v.totalDebtors === 0) return `אין לקוחות עם חוב פתוח (יתרת כל העונות, ${scopeLabel}).`;
  const head = `${v.totalDebtors} לקוחות חייבים סך הכל ${money(v.totalDebt)} (יתרת כל העונות, ${scopeLabel}):`;
  const lines = v.items.map((d, i) => {
    const checks = d.pendingChecks > 0 ? ` (מתוכם צ'קים דחויים שטרם נפרעו: ${money(d.pendingChecks)})` : '';
    return `${i + 1}. ${d.name || 'ללא שם'}: חוב ${money(d.balance)}${checks}`;
  });
  const notes: string[] = [];
  if (v.truncated) notes.push(`מוצגים ${v.returnedRows} מתוך ${v.totalDebtors} לקוחות.`);
  if (v.invalidRows > 0) notes.push(`${v.invalidRows} שורות הושמטו כי הנתונים בהן לא תקינים.`);
  return [head, ...lines, ...notes].join('\n');
}
