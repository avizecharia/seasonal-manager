import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductCarryOver1732000000000 implements MigrationInterface {
  name = 'AddProductCarryOver1732000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" ADD COLUMN "carryOver" boolean`);
    await q.query(`UPDATE "product" SET "carryOver" = ("moisture" = 'dry')`);
    await q.query(`ALTER TABLE "product" ALTER COLUMN "carryOver" SET DEFAULT true`);
    await q.query(`ALTER TABLE "product" ALTER COLUMN "carryOver" SET NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" DROP COLUMN "carryOver"`);
  }
}
