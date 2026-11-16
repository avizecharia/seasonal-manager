import { MigrationInterface, QueryRunner } from 'typeorm';
export class PaymentSeason1763310000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE payment ADD COLUMN "seasonId" integer NULL REFERENCES season(id)');
    await q.query('CREATE INDEX "IDX_payment_season" ON payment ("userId", "seasonId")');
  }
  async down(q: QueryRunner): Promise<void> { await q.query('ALTER TABLE payment DROP COLUMN "seasonId"'); }
}
