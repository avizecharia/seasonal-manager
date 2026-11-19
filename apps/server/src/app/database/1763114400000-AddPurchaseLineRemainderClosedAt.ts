import { MigrationInterface, QueryRunner } from 'typeorm';

/** Records when the user explicitly closed the not-yet-arrived remainder of a purchase line. Nullable, no backfill: older rows never recorded it. */
export class AddPurchaseLineRemainderClosedAt1763114400000 implements MigrationInterface {
  name = 'AddPurchaseLineRemainderClosedAt1763114400000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "purchase_line" ADD COLUMN "remainderClosedAt" date`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "purchase_line" DROP COLUMN "remainderClosedAt"`);
  }
}
