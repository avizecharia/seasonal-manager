import { MigrationInterface, QueryRunner } from 'typeorm';

/** Operational auth flags (freeze/mode) readable by every running instance; written only by cutover scripts. */
export class AddAuthControl1763400001000 implements MigrationInterface {
  name = 'AddAuthControl1763400001000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "auth_control" ("key" text PRIMARY KEY, "value" text NOT NULL)`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "auth_control"`);
  }
}
