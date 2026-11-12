import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentRedeemedAt1731600000000 implements MigrationInterface {
  name = 'AddPaymentRedeemedAt1731600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "payment" ADD COLUMN "redeemedAt" date`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "payment" DROP COLUMN "redeemedAt"`);
  }
}
