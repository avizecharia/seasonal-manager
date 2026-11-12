import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBoxClosedAs1731614400000 implements MigrationInterface {
  name = 'AddBoxClosedAs1731614400000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "box" ADD COLUMN "closedAs" varchar CHECK ("closedAs" IN ('spoiled','discarded'))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "box" DROP COLUMN "closedAs"`);
  }
}
