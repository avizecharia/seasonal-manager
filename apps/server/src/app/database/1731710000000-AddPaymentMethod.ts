import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPaymentMethod1731710000000 implements MigrationInterface {
  name = 'AddPaymentMethod1731710000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "payment" ADD COLUMN "method" varchar NOT NULL DEFAULT 'cash' CHECK ("method" IN ('cash','check','bank_transfer','bit','card'))`);
    await q.query(`UPDATE "payment" SET "method" = 'check' WHERE "dueDate" IS NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "payment" DROP COLUMN "method"`);
  }
}
