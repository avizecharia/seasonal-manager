import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddContactEmail1731800000000 implements MigrationInterface {
  name = 'AddContactEmail1731800000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "customer" ADD COLUMN "email" varchar`);
    await q.query(`ALTER TABLE "supplier" ADD COLUMN "email" varchar`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "customer" DROP COLUMN "email"`);
    await q.query(`ALTER TABLE "supplier" DROP COLUMN "email"`);
  }
}
