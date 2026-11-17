import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1763400000000 implements MigrationInterface {
  name = 'InitialSchema1763400000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "app_user" (
      "id" SERIAL PRIMARY KEY, "email" varchar NOT NULL UNIQUE, "passwordHash" varchar NOT NULL,
      "failedAttempts" int NOT NULL DEFAULT 0, "lockedUntil" timestamp, "createdAt" timestamp NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "auth_session" (
      "id" SERIAL PRIMARY KEY, "tokenHash" varchar NOT NULL UNIQUE, "userId" int NOT NULL,
      "createdAt" timestamp NOT NULL DEFAULT now(), "expiresAt" timestamp NOT NULL, "revokedAt" timestamptz)`);
    await q.query(`CREATE INDEX "auth_session_user_idx" ON "auth_session" ("userId")`);
    await q.query(`CREATE TABLE "auth_control" ("key" text PRIMARY KEY, "value" text NOT NULL)`);
    await q.query(`CREATE TABLE "legacy_exchange" (
      "id" SERIAL PRIMARY KEY, "legacyTokenHash" varchar NOT NULL UNIQUE, "userId" int NOT NULL,
      "sessionTokenHash" varchar NOT NULL,
      "exchangedAt" timestamp NOT NULL DEFAULT now(), "closedAt" timestamp)`);
    await q.query(`CREATE INDEX "legacy_exchange_session_idx" ON "legacy_exchange" ("sessionTokenHash")`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "legacy_exchange"`);
    await q.query(`DROP TABLE "auth_control"`);
    await q.query(`DROP TABLE "auth_session"`);
    await q.query(`DROP TABLE "app_user"`);
  }
}
