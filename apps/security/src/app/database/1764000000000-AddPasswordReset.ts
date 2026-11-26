import { MigrationInterface, QueryRunner } from 'typeorm';

/** Emailed password-reset tokens: hash-only storage, expiry and single-use marker. */
export class AddPasswordReset1764000000000 implements MigrationInterface {
  name = 'AddPasswordReset1764000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "password_reset" (
      "id" SERIAL PRIMARY KEY,
      "userId" integer NOT NULL,
      "tokenHash" varchar NOT NULL,
      "createdAt" bigint NOT NULL DEFAULT (FLOOR(EXTRACT(EPOCH FROM now())*1000)::bigint),
      "expiresAt" bigint NOT NULL,
      "usedAt" bigint NULL
    )`);
    await q.query('CREATE UNIQUE INDEX "IDX_password_reset_tokenHash" ON "password_reset" ("tokenHash")');
    await q.query('CREATE INDEX "IDX_password_reset_userId" ON "password_reset" ("userId")');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "password_reset"');
  }
}
