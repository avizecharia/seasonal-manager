import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProductMoisture1731607200000 implements MigrationInterface {
  name = 'AddProductMoisture1731607200000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" ADD COLUMN "moisture" varchar NOT NULL DEFAULT 'wet' CHECK ("moisture" IN ('dry','wet'))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" DROP COLUMN "moisture"`);
  }
}
