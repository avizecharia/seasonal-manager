import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLES = ['product_category', 'season', 'supplier', 'product', 'goods_receipt', 'box', 'customer', 'sale', 'payment', 'expense'];

export class AddUsers1731700000000 implements MigrationInterface {
  name = 'AddUsers1731700000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "app_user" (
      "id" SERIAL PRIMARY KEY, "email" varchar NOT NULL UNIQUE, "passwordHash" varchar NOT NULL,
      "failedAttempts" int NOT NULL DEFAULT 0, "lockedUntil" timestamp, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await q.query(`INSERT INTO "app_user" ("email", "passwordHash") VALUES ('demo@seasonal.local', '!')`);
    for (const t of TABLES) {
      await q.query(`ALTER TABLE "${t}" ADD COLUMN "userId" int`);
      await q.query(`UPDATE "${t}" SET "userId" = (SELECT "id" FROM "app_user" WHERE "email" = 'demo@seasonal.local')`);
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "userId" SET NOT NULL`);
      await q.query(`ALTER TABLE "${t}" ADD FOREIGN KEY ("userId") REFERENCES "app_user"("id") ON DELETE CASCADE`);
      await q.query(`CREATE INDEX "${t}_user_idx" ON "${t}" ("userId")`);
    }
    await q.query(`ALTER TABLE "product_category" DROP CONSTRAINT "product_category_name_key"`);
    await q.query(`ALTER TABLE "product_category" ADD CONSTRAINT "product_category_user_name_key" UNIQUE ("userId", "name")`);
    await q.query(`ALTER TABLE "season" DROP CONSTRAINT "season_categoryId_year_key"`);
    await q.query(`ALTER TABLE "season" ADD CONSTRAINT "season_user_categoryId_year_key" UNIQUE ("userId", "categoryId", "year")`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product_category" DROP CONSTRAINT "product_category_user_name_key"`);
    await q.query(`ALTER TABLE "product_category" ADD CONSTRAINT "product_category_name_key" UNIQUE ("name")`);
    await q.query(`ALTER TABLE "season" DROP CONSTRAINT "season_user_categoryId_year_key"`);
    await q.query(`ALTER TABLE "season" ADD CONSTRAINT "season_categoryId_year_key" UNIQUE ("categoryId", "year")`);
    for (const t of TABLES) await q.query(`ALTER TABLE "${t}" DROP COLUMN "userId"`);
    await q.query(`DROP TABLE "app_user"`);
  }
}
