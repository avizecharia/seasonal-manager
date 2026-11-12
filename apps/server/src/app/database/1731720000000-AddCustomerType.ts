import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCustomerType1731720000000 implements MigrationInterface {
  name = 'AddCustomerType1731720000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "customer" ADD COLUMN "type" varchar CHECK ("type" IN ('synagogue','private','reseller','retailer','other'))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "customer" DROP COLUMN "type"`);
  }
}
