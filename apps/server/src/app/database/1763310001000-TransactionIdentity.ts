import { MigrationInterface, QueryRunner } from 'typeorm';
export class TransactionIdentity1763310001000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE purchase ADD COLUMN revision integer NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE sale ADD COLUMN revision integer NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE sale ADD COLUMN "transactionId" uuid');
    // Preserve the exact pre-existing grouping without changing any amounts or state.
    await q.query(`UPDATE sale SET "transactionId" = md5("userId"::text || ':' || "customerId"::text || ':' || mode || ':' || "createdAt"::text)::uuid`);
    await q.query('ALTER TABLE sale ALTER COLUMN "transactionId" SET NOT NULL');
    await q.query('ALTER TABLE sale ALTER COLUMN "transactionId" SET DEFAULT gen_random_uuid()');
    await q.query('CREATE INDEX "IDX_sale_transaction" ON sale ("userId", "transactionId")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE sale DROP COLUMN "transactionId", DROP COLUMN revision');
    await q.query('ALTER TABLE purchase DROP COLUMN revision');
  }
}
