import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSaleStatus1731900000000 implements MigrationInterface {
  name = 'AddSaleStatus1731900000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "sale" ADD COLUMN "status" varchar NOT NULL DEFAULT 'active'`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "sale" DROP COLUMN "status"`);
  }
}
