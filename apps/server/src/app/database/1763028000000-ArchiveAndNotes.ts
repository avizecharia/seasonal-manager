import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds archive markers to partners/products and free-text notes to every user-facing record. */
export class ArchiveAndNotes1763028000000 implements MigrationInterface {
  name = 'ArchiveAndNotes1763028000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "customer" ADD COLUMN "notes" text, ADD COLUMN "archivedAt" timestamptz`);
    await q.query(`ALTER TABLE "supplier" ADD COLUMN "notes" text, ADD COLUMN "archivedAt" timestamptz`);
    await q.query(`ALTER TABLE "product" ADD COLUMN "notes" text, ADD COLUMN "archivedAt" timestamptz`);
    await q.query(`ALTER TABLE "purchase" ADD COLUMN "notes" text`);
    await q.query(`ALTER TABLE "sale" ADD COLUMN "notes" text`);
    await q.query(`ALTER TABLE "expense" ADD COLUMN "notes" text`);
    await q.query(`ALTER TABLE "payment" ADD COLUMN "notes" text`);
    await q.query(`ALTER TABLE "goods_receipt" ADD COLUMN "notes" text`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "goods_receipt" DROP COLUMN "notes"`);
    await q.query(`ALTER TABLE "payment" DROP COLUMN "notes"`);
    await q.query(`ALTER TABLE "expense" DROP COLUMN "notes"`);
    await q.query(`ALTER TABLE "sale" DROP COLUMN "notes"`);
    await q.query(`ALTER TABLE "purchase" DROP COLUMN "notes"`);
    await q.query(`ALTER TABLE "product" DROP COLUMN "notes", DROP COLUMN "archivedAt"`);
    await q.query(`ALTER TABLE "supplier" DROP COLUMN "notes", DROP COLUMN "archivedAt"`);
    await q.query(`ALTER TABLE "customer" DROP COLUMN "notes", DROP COLUMN "archivedAt"`);
  }
}
