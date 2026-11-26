import { MigrationInterface, QueryRunner } from 'typeorm';

/** Durable delivery for password recovery: per-token delivery bookkeeping and the anonymous request queue. */
export class AddResetDeliveryOutbox1764200000000 implements MigrationInterface {
  name = 'AddResetDeliveryOutbox1764200000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "password_reset" ADD COLUMN "sentAt" bigint NULL`);
    await q.query(`ALTER TABLE "password_reset" ADD COLUMN "deliveryAttempts" integer NOT NULL DEFAULT 0`);
    await q.query(`ALTER TABLE "password_reset" ADD COLUMN "requestId" integer NULL`);
    await q.query(`CREATE TABLE "password_reset_request" (
      "id" SERIAL PRIMARY KEY,
      "email" varchar NOT NULL,
      "createdAt" bigint NOT NULL DEFAULT (FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint),
      "expiresAt" bigint NOT NULL,
      "nextAttemptAt" bigint NOT NULL DEFAULT (FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint),
      "claimedAt" bigint NULL,
      "claimId" varchar NULL,
      "activeTokenId" integer NULL,
      "sendState" varchar NULL,
      "attempts" integer NOT NULL DEFAULT 0
    )`);
    await q.query('CREATE INDEX "IDX_password_reset_request_email" ON "password_reset_request" ("email")');
    await q.query('CREATE INDEX "IDX_password_reset_request_due" ON "password_reset_request" ("nextAttemptAt")');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "password_reset_request"');
    await q.query('ALTER TABLE "password_reset" DROP COLUMN "requestId"');
    await q.query('ALTER TABLE "password_reset" DROP COLUMN "deliveryAttempts"');
    await q.query('ALTER TABLE "password_reset" DROP COLUMN "sentAt"');
  }
}
