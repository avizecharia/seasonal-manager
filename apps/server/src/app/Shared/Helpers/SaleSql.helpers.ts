/**
 * Canonical money expressions as raw SQL fragments (server-only).
 * TS twins live in libs/shared-types/src/lib/money.ts; apps/server/src/app/tests/money-parity.int.spec.ts locks them equal.
 * Aliases required in scope: sale (with its box and product joined) for LINE_AMOUNT_SQL, box + receipt for BOX_COST_SQL.
 * Consignment debt rounds per line to agorot, half away from zero - the single per-line rounding exception (twin: consignmentOwed).
 */
export const LINE_AMOUNT_SQL = 'COALESCE(sale."overrideBoxPrice", sale.quantity * COALESCE(sale."overridePrice", product."basePrice"))';
export const BOX_COST_SQL = 'COALESCE(receipt."boxPrice", box."itemCount" * receipt."unitCost")';
export const consignmentOwedSql = (lineAmountSql: string) => `ROUND(${lineAmountSql} * receipt."consignmentPercent" / 100, 2)`;
