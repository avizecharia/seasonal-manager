import { MigrationInterface, QueryRunner } from 'typeorm';
export class CancellationHistory1763310002000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE cancelled_order (
      id SERIAL PRIMARY KEY, "userId" integer NOT NULL, "transactionId" uuid NOT NULL,
      "seasonId" integer NOT NULL, "customerId" integer NOT NULL, "cancelledAt" timestamptz NOT NULL,
      rows jsonb NOT NULL, "originalRecords" jsonb NOT NULL,
      UNIQUE ("userId", "transactionId")
    )`);
    await q.query('CREATE INDEX "IDX_cancelled_order_user_season" ON cancelled_order ("userId", "seasonId")');
  }
  async down(q: QueryRunner): Promise<void> { await q.query('DROP TABLE cancelled_order'); }
}
