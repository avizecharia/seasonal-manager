import { MigrationInterface, QueryRunner } from 'typeorm';

/** סכמה ראשונית. כתובה ידנית (SQL מפורש) כדי שאפשר יהיה לסקור אותה. */
export class InitialSchema1731340800000 implements MigrationInterface {
  name = 'InitialSchema1731340800000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "product_category" (
      "id" SERIAL PRIMARY KEY, "name" varchar NOT NULL UNIQUE)`);
    await q.query(`CREATE TABLE "season" (
      "id" SERIAL PRIMARY KEY,
      "categoryId" int NOT NULL REFERENCES "product_category"("id"),
      "year" int NOT NULL, "name" varchar NOT NULL,
      "startDate" date NOT NULL, "endDate" date NOT NULL,
      "active" boolean NOT NULL DEFAULT false,
      UNIQUE ("categoryId", "year"), CHECK ("endDate" >= "startDate"))`);
    await q.query(`CREATE TABLE "supplier" (
      "id" SERIAL PRIMARY KEY, "name" varchar NOT NULL, "phone" varchar)`);
    await q.query(`CREATE TABLE "product" (
      "id" SERIAL PRIMARY KEY,
      "categoryId" int NOT NULL REFERENCES "product_category"("id"),
      "name" varchar NOT NULL, "species" varchar, "grade" varchar,
      "basePrice" numeric(10,2) NOT NULL CHECK ("basePrice" >= 0))`);
    await q.query(`CREATE TABLE "goods_receipt" (
      "id" SERIAL PRIMARY KEY,
      "seasonId" int NOT NULL REFERENCES "season"("id"),
      "supplierId" int NOT NULL REFERENCES "supplier"("id"),
      "type" varchar NOT NULL CHECK ("type" IN ('regular','consignment')),
      "consignmentPercent" numeric(5,2), "unitCost" numeric(10,2),
      "receivedAt" date NOT NULL,
      CHECK (("type" = 'consignment' AND "consignmentPercent" > 0 AND "consignmentPercent" <= 100 AND "unitCost" IS NULL)
          OR ("type" = 'regular' AND "consignmentPercent" IS NULL)))`);
    await q.query(`CREATE TABLE "box" (
      "id" SERIAL PRIMARY KEY,
      "seasonId" int NOT NULL REFERENCES "season"("id"),
      "productId" int NOT NULL REFERENCES "product"("id"),
      "goodsReceiptId" int NOT NULL REFERENCES "goods_receipt"("id"),
      "itemCount" int NOT NULL CHECK ("itemCount" > 0))`);
    await q.query(`CREATE INDEX "box_season_idx" ON "box" ("seasonId")`);
    await q.query(`CREATE TABLE "customer" (
      "id" SERIAL PRIMARY KEY, "name" varchar NOT NULL, "phone" varchar)`);
    await q.query(`CREATE TABLE "sale" (
      "id" SERIAL PRIMARY KEY,
      "seasonId" int NOT NULL REFERENCES "season"("id"),
      "customerId" int NOT NULL REFERENCES "customer"("id"),
      "boxId" int NOT NULL REFERENCES "box"("id"),
      "mode" varchar NOT NULL CHECK ("mode" IN ('on_spot','pre_order','on_credit')),
      "quantity" int NOT NULL CHECK ("quantity" > 0),
      "overridePrice" numeric(10,2) CHECK ("overridePrice" >= 0),
      "pickedUp" boolean NOT NULL DEFAULT false,
      "createdAt" timestamp NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "payment" (
      "id" SERIAL PRIMARY KEY,
      "direction" varchar NOT NULL CHECK ("direction" IN ('from_customer','to_supplier')),
      "customerId" int REFERENCES "customer"("id"),
      "supplierId" int REFERENCES "supplier"("id"),
      "amount" numeric(10,2) NOT NULL CHECK ("amount" > 0),
      "paidAt" date NOT NULL, "dueDate" date,
      CHECK (("direction" = 'from_customer' AND "customerId" IS NOT NULL AND "supplierId" IS NULL)
          OR ("direction" = 'to_supplier' AND "supplierId" IS NOT NULL AND "customerId" IS NULL)),
      CHECK ("dueDate" IS NULL OR "dueDate" <= "paidAt" + 90))`);
  }

  async down(q: QueryRunner): Promise<void> {
    for (const t of ['payment', 'sale', 'customer', 'box', 'goods_receipt', 'product', 'supplier', 'season', 'product_category']) {
      await q.query(`DROP TABLE IF EXISTS "${t}"`);
    }
  }
}
