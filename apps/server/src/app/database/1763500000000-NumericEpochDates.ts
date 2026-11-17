import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Converts every date column to epoch-millisecond bigint (the getTime() representation).
 * Calendar-preserving: 'date' columns become UTC-midnight anchors of the stored day; timestamp/timestamptz
 * columns retain their UTC instant to millisecond precision; sub-ms fractions are floored.
 * Historical exact values require a verified pre-migration native backup.
 * Naive timestamp UTC provenance must be verified before deployment.
 * No table is truncated and no row is deleted.
 */
const EPOCH_DEFAULT = `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint`;

/** [table, [date-only columns], [instant columns]] */
const BUSINESS: [string, string[], string[]][] = [
  ['season', ['startDate', 'endDate'], []],
  ['purchase_line', ['arrivedAt', 'remainderClosedAt'], []],
  ['goods_receipt', ['receivedAt'], []],
  ['payment', ['paidAt', 'dueDate', 'redeemedAt'], []],
  ['expense', ['spentAt'], []],
  ['purchase', [], ['createdAt', 'activatedAt', 'fulfilledAt']],
  ['sale', [], ['createdAt']],
  ['cancelled_order', [], ['cancelledAt']],
  ['supplier', [], ['archivedAt']],
  ['product', [], ['archivedAt']],
  ['customer', [], ['archivedAt']],
];

const dateToAnchor = (col: string) => `(EXTRACT(EPOCH FROM "${col}")*1000)::bigint`;
const instantToMs = (col: string, utcWall = false) => `FLOOR(EXTRACT(EPOCH FROM ${utcWall ? `("${col}" AT TIME ZONE 'UTC')` : `"${col}"`})*1000)::bigint`;
const anchorToDate = (col: string) => `(to_timestamp("${col}"/1000.0) AT TIME ZONE 'UTC')::date`;
const msToInstant = (col: string) => `to_timestamp("${col}"/1000.0)`;


async function convertCancelledSnapshots(q: QueryRunner, toNumbers: boolean): Promise<void> {
  const records: { id: number; rows: Record<string, unknown>[]; originalRecords: Record<string, unknown>[] }[] =
    await q.query('SELECT id, rows, "originalRecords" FROM cancelled_order');
  const convert = (row: Record<string, unknown>) => {
    const copy = { ...row };
    for (const key of ['createdAt', 'cancelledAt']) {
      const value = copy[key];
      if (toNumbers && typeof value === 'string') {
        const ms = Date.parse(value);
        if (!Number.isFinite(ms)) throw new Error(`Invalid historical ${key} in cancelled snapshot`);
        copy[key] = ms;
      } else if (!toNumbers && typeof value === 'number') copy[key] = new Date(value).toISOString();
    }
    return copy;
  };
  for (const record of records) await q.query(
    'UPDATE cancelled_order SET rows=$1::jsonb, "originalRecords"=$2::jsonb WHERE id=$3',
    [JSON.stringify(record.rows.map(convert)), JSON.stringify(record.originalRecords.map(convert)), record.id]);
}

export class NumericEpochDates1763500000000 implements MigrationInterface {
  name = 'NumericEpochDates1763500000000';

  async up(q: QueryRunner): Promise<void> {
    await convertCancelledSnapshots(q, true);
    // Table-level CHECKs that mix two date columns break mid-conversion (mixed types); drop and re-add.
    for (const t of ['season', 'payment']) {
      const cons: { conname: string }[] = await q.query(
        `SELECT conname FROM pg_constraint WHERE conrelid = '"${t}"'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%Date%'`);
      for (const c of cons) await q.query(`ALTER TABLE "${t}" DROP CONSTRAINT "${c.conname}"`);
    }
    // A now() default blocks ALTER TYPE; drop first, re-set as epoch ms after.
    for (const [t, c] of [['sale', 'createdAt'], ['app_user', 'createdAt'], ['purchase', 'createdAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" DROP DEFAULT`);
    for (const [table, dates, instants] of BUSINESS) {
      for (const col of dates) await q.query(`ALTER TABLE "${table}" ALTER COLUMN "${col}" TYPE bigint USING ${dateToAnchor(col)}`);
      for (const col of instants) await q.query(`ALTER TABLE "${table}" ALTER COLUMN "${col}" TYPE bigint USING ${instantToMs(col, table === 'sale')}`);
    }
    // app_user rows (logins) are preserved; only the column types change.
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "lockedUntil" TYPE bigint USING ${instantToMs('lockedUntil', true)}`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" TYPE bigint USING ${instantToMs('createdAt', true)}`);
    for (const [t, c] of [['sale', 'createdAt'], ['app_user', 'createdAt'], ['purchase', 'createdAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" SET DEFAULT ${EPOCH_DEFAULT}`);
    await q.query(`ALTER TABLE "season" ADD CONSTRAINT "season_check" CHECK ("endDate" >= "startDate")`);
    // Was: "dueDate" <= "paidAt" + 90 (date + 90 days). 90 days in epoch ms.
    await q.query(`ALTER TABLE "payment" ADD CONSTRAINT "payment_check1" CHECK ("dueDate" IS NULL OR "dueDate" <= "paidAt" + 7776000000)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await convertCancelledSnapshots(q, false);
    await q.query(`ALTER TABLE "season" DROP CONSTRAINT IF EXISTS "season_check"`);
    await q.query(`ALTER TABLE "payment" DROP CONSTRAINT IF EXISTS "payment_check1"`);
    for (const [t, c] of [['sale', 'createdAt'], ['app_user', 'createdAt'], ['purchase', 'createdAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" DROP DEFAULT`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" TYPE timestamp USING (${msToInstant('createdAt')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "lockedUntil" TYPE timestamp USING (${msToInstant('lockedUntil')} AT TIME ZONE 'UTC')`);
    for (const [table, dates, instants] of BUSINESS) {
      for (const col of dates) await q.query(`ALTER TABLE "${table}" ALTER COLUMN "${col}" TYPE date USING ${anchorToDate(col)}`);
      for (const col of instants) await q.query(`ALTER TABLE "${table}" ALTER COLUMN "${col}" TYPE ${table === 'sale' ? 'timestamp' : 'timestamptz'} USING ${table === 'sale' ? `(${msToInstant(col)} AT TIME ZONE 'UTC')` : msToInstant(col)}`);
    }
    for (const [t, c] of [['sale', 'createdAt'], ['app_user', 'createdAt'], ['purchase', 'createdAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" SET DEFAULT now()`);
    await q.query(`ALTER TABLE "season" ADD CONSTRAINT "season_check" CHECK ("endDate" >= "startDate")`);
    await q.query(`ALTER TABLE "payment" ADD CONSTRAINT "payment_check1" CHECK ("dueDate" IS NULL OR "dueDate" <= "paidAt" + 90)`);
  }
  }
