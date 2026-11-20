/**
 * Canonical money math for seasonal-manager.
 *
 * Persisted money is numeric(10,2) shekels. Arithmetic happens in integer agorot so
 * TypeScript and Postgres (exact numeric) always agree. The SQL twins of these
 * functions live in apps/server/src/app/Shared/Helpers/SaleSql.helpers.ts and are
 * locked to this file by apps/server/src/app/tests/money-parity.int.spec.ts.
 *
 * Rounding policy: amounts are stored and summed exactly (integer agorot); the only
 * rounding happens at render (to 2 decimals) and - the single explicit exception -
 * per-line consignment debt, which rounds half away from zero to match Postgres ROUND.
 */

export const AGOROT_PER_SHEKEL = 100;
/** Consignment percent is numeric(5,2): 12.5% is stored as 12.5 and computed as 1250/10000. */
export const BASIS_POINTS = 10_000;

/** Shekels (at most 2 decimals, from numeric(10,2)) -> integer agorot. */
export const toAgorot = (shekels: number): number => Math.round(shekels * AGOROT_PER_SHEKEL);

/** Integer agorot -> shekels. */
export const fromAgorot = (agorot: number): number => agorot / AGOROT_PER_SHEKEL;

/** Round to integer agorot, half away from zero - matches Postgres ROUND(numeric). */
export const roundAgorot = (agorot: number): number => Math.sign(agorot) * Math.round(Math.abs(agorot));

/**
 * Canonical line amount (shekels): a per-box override covers the whole line;
 * otherwise quantity x the effective unit price (override falls back to base).
 * Twin: LINE_AMOUNT_SQL.
 */
export const lineAmount = (line: { quantity: number; basePrice: number; overridePrice?: number | null; overrideBoxPrice?: number | null }): number =>
  fromAgorot(line.overrideBoxPrice != null ? toAgorot(line.overrideBoxPrice) : line.quantity * toAgorot(line.overridePrice ?? line.basePrice));

/**
 * Canonical cost of one box (shekels): a receipt-level per-box price covers the whole
 * box; otherwise items x unit cost. Twin: BOX_COST_SQL.
 */
export const boxCost = (box: { itemCount: number; unitCost?: number | null; boxPrice?: number | null }): number =>
  fromAgorot(box.boxPrice != null ? toAgorot(box.boxPrice) : box.itemCount * toAgorot(box.unitCost ?? 0));

/**
 * Consignment debt for one sale line (shekels): percent of the line amount, rounded to
 * agorot half away from zero (the single per-line rounding exception). Twin: consignmentOwedSql.
 */
export const consignmentOwed = (lineAmountShekels: number, percent: number): number =>
  fromAgorot(roundAgorot((toAgorot(lineAmountShekels) * toAgorot(percent)) / BASIS_POINTS));

/** Round a shekel amount to 2 decimals, half away from zero - the render rounding. */
export const roundToAgorot = (shekels: number): number => fromAgorot(roundAgorot(toAgorot(shekels)));

/** Price entry basis for purchase/order lines: per-unit price, or an exact price for the whole box. */
export type PriceMode = 'per_unit' | 'per_box_exact';

/**
 * Canonical cost of one box in integer agorot: an exact per-box price (agorot) wins
 * over items x unit cost. Agorot twin of boxCost; use for preflight/draft sums so
 * manifest math never re-derives the formula.
 */
export const boxCostAgorot = (box: { itemCount: number; unitCost?: number | null; boxPriceCents?: number | null }): number =>
  box.boxPriceCents ?? box.itemCount * toAgorot(box.unitCost ?? 0);

/** Canonical purchase line total in integer agorot: boxCount x box cost in agorot. */
export const purchaseLineTotalAgorot = (line: { boxCount: number; itemCount: number; unitCost?: number | null; boxPriceCents?: number | null }): number =>
  line.boxCount * boxCostAgorot(line);
