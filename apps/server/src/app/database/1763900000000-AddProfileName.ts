import { MigrationInterface, QueryRunner } from 'typeorm';
export class AddProfileName1763900000000 implements MigrationInterface {
  name = 'AddProfileName1763900000000';
  async up(q: QueryRunner): Promise<void> { await q.query('ALTER TABLE "app_user" ADD COLUMN "name" varchar(100) NULL'); }
  async down(q: QueryRunner): Promise<void> { await q.query('ALTER TABLE "app_user" DROP COLUMN "name"'); }
}
