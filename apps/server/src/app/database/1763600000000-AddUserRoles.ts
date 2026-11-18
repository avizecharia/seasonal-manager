import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Admin-only user creation: role + forced password replacement on the app DB's app_user mirror.
 * No account is elevated here: the owner account's admin elevation is a separate step that
 * runs only after its password has been replaced with a strong vault-generated one, so a
 * known-weak credential never holds admin powers at any point in time.
 */
export class AddUserRoles1763600000000 implements MigrationInterface {
  name = 'AddUserRoles1763600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "app_user" ADD COLUMN "role" varchar NOT NULL DEFAULT 'user'`);
    await q.query(`ALTER TABLE "app_user" ADD COLUMN "mustChangePassword" boolean NOT NULL DEFAULT false`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "app_user" DROP COLUMN "mustChangePassword"`);
    await q.query(`ALTER TABLE "app_user" DROP COLUMN "role"`);
  }
}
