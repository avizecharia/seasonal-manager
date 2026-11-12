import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchaseLines1732200000000 implements MigrationInterface {
  name = 'AddPurchaseLines1732200000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "purchase_line" (
      "id" SERIAL PRIMARY KEY,
      "userId" integer NOT NULL,
      "purchaseId" integer NOT NULL REFERENCES "purchase"("id") ON DELETE CASCADE,
      "productId" integer NOT NULL REFERENCES "product"("id") ON DELETE CASCADE,
      "boxCount" integer NOT NULL,
      "itemsPerBox" integer NOT NULL,
      "arrivedBoxCount" integer NOT NULL DEFAULT 0,
      "status" varchar NOT NULL DEFAULT 'pending',
      "arrivedAt" date
    )`);
    await q.query(`CREATE INDEX "IDX_purchase_line_user" ON "purchase_line" ("userId")`);
    await q.query(`INSERT INTO "purchase_line" ("userId", "purchaseId", "productId", "boxCount", "itemsPerBox", "arrivedBoxCount", "status", "arrivedAt")
      SELECT gr."userId", gr."purchaseId", b."productId", COUNT(*), b."itemCount", COUNT(*), 'arrived', MAX(gr."receivedAt")
      FROM "box" b
      JOIN "goods_receipt" gr ON gr."id" = b."goodsReceiptId"
      WHERE gr."purchaseId" IS NOT NULL
      GROUP BY gr."userId", gr."purchaseId", b."productId", b."itemCount"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "purchase_line"`);
  }
}
