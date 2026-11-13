import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductPricing1732400000000 implements MigrationInterface {
  name = 'ProductPricing1732400000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" ADD COLUMN "purchaseCost" numeric(10,2)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" DROP COLUMN "purchaseCost"`);
  }
}
