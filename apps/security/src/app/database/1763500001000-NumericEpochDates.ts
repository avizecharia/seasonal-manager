import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Converts the security schema's seven timestamp columns to epoch-millisecond bigint.
 * EXTRACT(EPOCH ...) treats a timestamp-without-tz stored wall clock as UTC
 * (provenance must be verified before deployment) and a timestamptz as the absolute instant, both session-TZ
 * independent. Sub-ms fractions are floored; a verified native backup retains originals.
 */
const EPOCH_DEFAULT = `FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint`;
const toMs = (col: string) => `FLOOR(EXTRACT(EPOCH FROM ${col === 'revokedAt' ? `"${col}"` : `("${col}" AT TIME ZONE 'UTC')`})*1000)::bigint`;
const toTs = (col: string) => `to_timestamp("${col}"/1000.0)`;

export class NumericEpochDates1763500001000 implements MigrationInterface {
  name = 'NumericEpochDates1763500001000';

  async up(q: QueryRunner): Promise<void> {
    // A now() default blocks ALTER TYPE; drop first, re-set as epoch ms after.
    for (const [t, c] of [['app_user', 'createdAt'], ['auth_session', 'createdAt'], ['legacy_exchange', 'exchangedAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" DROP DEFAULT`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "lockedUntil" TYPE bigint USING ${toMs('lockedUntil')}`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" TYPE bigint USING ${toMs('createdAt')}`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" SET DEFAULT ${EPOCH_DEFAULT}`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "createdAt" TYPE bigint USING ${toMs('createdAt')}`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "createdAt" SET DEFAULT ${EPOCH_DEFAULT}`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "expiresAt" TYPE bigint USING ${toMs('expiresAt')}`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "revokedAt" TYPE bigint USING ${toMs('revokedAt')}`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "exchangedAt" TYPE bigint USING ${toMs('exchangedAt')}`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "exchangedAt" SET DEFAULT ${EPOCH_DEFAULT}`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "closedAt" TYPE bigint USING ${toMs('closedAt')}`);
  }

  async down(q: QueryRunner): Promise<void> {
    for (const [t, c] of [['app_user', 'createdAt'], ['auth_session', 'createdAt'], ['legacy_exchange', 'exchangedAt']])
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "${c}" DROP DEFAULT`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "lockedUntil" TYPE timestamp USING (${toTs('lockedUntil')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" TYPE timestamp USING (${toTs('createdAt')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "app_user" ALTER COLUMN "createdAt" SET DEFAULT now()`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "createdAt" TYPE timestamp USING (${toTs('createdAt')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "createdAt" SET DEFAULT now()`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "expiresAt" TYPE timestamp USING (${toTs('expiresAt')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "auth_session" ALTER COLUMN "revokedAt" TYPE timestamptz USING ${toTs('revokedAt')}`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "exchangedAt" TYPE timestamp USING (${toTs('exchangedAt')} AT TIME ZONE 'UTC')`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "exchangedAt" SET DEFAULT now()`);
    await q.query(`ALTER TABLE "legacy_exchange" ALTER COLUMN "closedAt" TYPE timestamp USING (${toTs('closedAt')} AT TIME ZONE 'UTC')`);
  }
}
