import { MigrationInterface, QueryRunner } from 'typeorm';

/** What the model may see of an assistant answer (data values replaced by markers). Nullable: older rows have none. */
export class AddAssistantProviderContent1763500004000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE assistant_message ADD COLUMN "providerContent" text');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE assistant_message DROP COLUMN "providerContent"');
  }
}
