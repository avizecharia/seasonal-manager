import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Customer sale prices may be zero or negative on regular goods (approved rule).
 * The >= 0 rule for consignment goods cannot live in a row-local CHECK because the
 * goods type sits on the box's goods receipt, so it is enforced in SaleService.
 * The floor below only keeps prices inside the shared +/-1,000,000 bound.
 */
export class AllowNegativeRegularSalePrice1763700000000 implements MigrationInterface {
  name = 'AllowNegativeRegularSalePrice1763700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "sale" DROP CONSTRAINT "sale_overridePrice_check"`);
    await q.query(`ALTER TABLE "sale" ADD CONSTRAINT "sale_overridePrice_check" CHECK ("overridePrice" >= -1000000)`);
  }

  /** Refuses cleanly while negative prices exist: restoring the old rule must never rewrite or delete sales. */
  async down(q: QueryRunner): Promise<void> {
    const rows = (await q.query(`SELECT COUNT(*)::int AS count FROM "sale" WHERE "overridePrice" < 0`)) as { count: number }[];
    if (rows[0].count > 0) throw new Error(`Cannot restore the non-negative sale price rule: ${rows[0].count} sale(s) have a negative price`);
    await q.query(`ALTER TABLE "sale" DROP CONSTRAINT "sale_overridePrice_check"`);
    await q.query(`ALTER TABLE "sale" ADD CONSTRAINT "sale_overridePrice_check" CHECK ("overridePrice" >= 0)`);
  }
}
