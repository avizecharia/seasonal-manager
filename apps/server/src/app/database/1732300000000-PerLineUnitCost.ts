import { MigrationInterface, QueryRunner } from 'typeorm';

export class PerLineUnitCost1732300000000 implements MigrationInterface {
  name = 'PerLineUnitCost1732300000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "purchase_line" ADD COLUMN "unitCost" numeric(10,2)`);
    await q.query(`UPDATE "purchase_line" pl SET "unitCost" = p."unitCost" FROM "purchase" p WHERE p."id" = pl."purchaseId" AND p."type" = 'regular'`);
    await q.query(`ALTER TABLE "purchase" DROP COLUMN "unitCost"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "purchase" ADD COLUMN "unitCost" numeric(10,2)`);
    await q.query(`UPDATE "purchase" p SET "unitCost" = (
      SELECT pl."unitCost" FROM "purchase_line" pl WHERE pl."purchaseId" = p."id" AND pl."unitCost" IS NOT NULL ORDER BY pl."id" LIMIT 1
    ) WHERE p."type" = 'regular'`);
    await q.query(`ALTER TABLE "purchase_line" DROP COLUMN "unitCost"`);
  }
}
