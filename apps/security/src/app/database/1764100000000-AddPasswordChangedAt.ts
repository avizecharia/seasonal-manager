import { MigrationInterface, QueryRunner } from 'typeorm';

/** Credential-change fence for legacy HMAC sessions (see SecurityUserEntity.passwordChangedAt). */
export class AddPasswordChangedAt1764100000000 implements MigrationInterface {
  name = 'AddPasswordChangedAt1764100000000';
  async up(q: QueryRunner): Promise<void> { await q.query('ALTER TABLE "app_user" ADD COLUMN "passwordChangedAt" bigint NULL'); }
  async down(q: QueryRunner): Promise<void> { await q.query('ALTER TABLE "app_user" DROP COLUMN "passwordChangedAt"'); }
}
