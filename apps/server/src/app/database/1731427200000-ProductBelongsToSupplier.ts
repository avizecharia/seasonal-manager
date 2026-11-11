import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProductBelongsToSupplier1731427200000 implements MigrationInterface {
  name = 'ProductBelongsToSupplier1731427200000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" ADD COLUMN "supplierId" int REFERENCES "supplier"("id")`);
    await q.query(`
      WITH pairs AS (
        SELECT DISTINCT b."productId" AS pid, gr."supplierId" AS sid
        FROM "box" b JOIN "goods_receipt" gr ON gr."id" = b."goodsReceiptId"
      ), ranked AS (
        SELECT pid, sid, ROW_NUMBER() OVER (PARTITION BY pid ORDER BY sid) AS rn FROM pairs
      )
      UPDATE "product" p SET "supplierId" = r.sid FROM ranked r WHERE r.pid = p."id" AND r.rn = 1`);
    const extraPairs: { pid: number; sid: number }[] = await q.query(`
      SELECT pid, sid FROM (
        SELECT DISTINCT b."productId" AS pid, gr."supplierId" AS sid
        FROM "box" b JOIN "goods_receipt" gr ON gr."id" = b."goodsReceiptId"
      ) pairs WHERE sid <> (SELECT "supplierId" FROM "product" WHERE "id" = pid)`);
    for (const { pid, sid } of extraPairs) {
      const [{ id }] = await q.query(
        `INSERT INTO "product" ("categoryId", "name", "species", "grade", "basePrice", "supplierId")
         SELECT "categoryId", "name", "species", "grade", "basePrice", $2 FROM "product" WHERE "id" = $1 RETURNING "id"`,
        [pid, sid],
      );
      await q.query(
        `UPDATE "box" SET "productId" = $1 WHERE "productId" = $2
         AND "goodsReceiptId" IN (SELECT "id" FROM "goods_receipt" WHERE "supplierId" = $3)`,
        [id, pid, sid],
      );
    }
    await q.query(`DELETE FROM "product" WHERE "supplierId" IS NULL`);
    await q.query(`ALTER TABLE "product" ALTER COLUMN "supplierId" SET NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" DROP COLUMN "supplierId"`);
  }
}
