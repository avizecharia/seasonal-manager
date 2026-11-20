import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dual price entry (per-box alongside per-unit) and the per-product low-stock alert threshold.
 * Nullable basis columns; XOR keeps one price basis per row. alertThreshold counts cartons, 0 = alert only when sold out.
 */
export class AddBoxPricingAndAlertThreshold1764000000000 implements MigrationInterface {
  name = 'AddBoxPricingAndAlertThreshold1764000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "sale" ADD COLUMN "overrideBoxPrice" numeric(10,2)`);
    await q.query(`ALTER TABLE "sale" ADD CONSTRAINT "sale_box_price_xor" CHECK ("overrideBoxPrice" IS NULL OR "overridePrice" IS NULL)`);
    await q.query(`ALTER TABLE "purchase_line" ADD COLUMN "boxPrice" numeric(10,2)`);
    await q.query(`ALTER TABLE "purchase_line" ADD CONSTRAINT "purchase_line_box_price_xor" CHECK ("boxPrice" IS NULL OR "unitCost" IS NULL)`);
    await q.query(`ALTER TABLE "goods_receipt" ADD COLUMN "boxPrice" numeric(10,2)`);
    await q.query(`ALTER TABLE "goods_receipt" ADD CONSTRAINT "goods_receipt_box_price_xor" CHECK ("boxPrice" IS NULL OR "unitCost" IS NULL)`);
    await q.query(`ALTER TABLE "product" ADD COLUMN "alertThreshold" integer NOT NULL DEFAULT 0`);
    await q.query(`ALTER TABLE "product" ADD CONSTRAINT "product_alert_threshold_check" CHECK ("alertThreshold" >= 0)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "product" DROP CONSTRAINT "product_alert_threshold_check"`);
    await q.query(`ALTER TABLE "product" DROP COLUMN "alertThreshold"`);
    await q.query(`ALTER TABLE "goods_receipt" DROP CONSTRAINT "goods_receipt_box_price_xor"`);
    await q.query(`ALTER TABLE "goods_receipt" DROP COLUMN "boxPrice"`);
    await q.query(`ALTER TABLE "purchase_line" DROP CONSTRAINT "purchase_line_box_price_xor"`);
    await q.query(`ALTER TABLE "purchase_line" DROP COLUMN "boxPrice"`);
    await q.query(`ALTER TABLE "sale" DROP CONSTRAINT "sale_box_price_xor"`);
    await q.query(`ALTER TABLE "sale" DROP COLUMN "overrideBoxPrice"`);
  }
}
