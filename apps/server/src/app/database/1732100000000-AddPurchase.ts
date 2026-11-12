import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchase1732100000000 implements MigrationInterface {
  name = 'AddPurchase1732100000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "purchase" (
      "id" SERIAL PRIMARY KEY,
      "userId" integer NOT NULL,
      "seasonId" integer NOT NULL REFERENCES "season"("id") ON DELETE CASCADE,
      "supplierId" integer NOT NULL REFERENCES "supplier"("id") ON DELETE CASCADE,
      "type" varchar NOT NULL,
      "consignmentPercent" numeric(5,2),
      "unitCost" numeric(10,2),
      "status" varchar NOT NULL DEFAULT 'draft',
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "activatedAt" timestamptz,
      "fulfilledAt" timestamptz,
      "receiptId" integer
    )`);
    await q.query(`ALTER TABLE "goods_receipt" ADD COLUMN "purchaseId" integer REFERENCES "purchase"("id") ON DELETE SET NULL`);
    await q.query(`INSERT INTO "purchase" ("userId", "seasonId", "supplierId", "type", "consignmentPercent", "unitCost", "status", "createdAt", "fulfilledAt", "receiptId")
      SELECT "userId", "seasonId", "supplierId", "type", "consignmentPercent", "unitCost", 'fulfilled', now(), now(), "id" FROM "goods_receipt"`);
    await q.query(`UPDATE "goods_receipt" gr SET "purchaseId" = p."id" FROM "purchase" p WHERE p."receiptId" = gr."id"`);
    await q.query(`ALTER TABLE "purchase" DROP COLUMN "receiptId"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "goods_receipt" DROP COLUMN "purchaseId"`);
    await q.query(`DROP TABLE "purchase"`);
  }
}
