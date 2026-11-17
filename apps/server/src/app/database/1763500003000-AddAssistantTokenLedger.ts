import { MigrationInterface, QueryRunner } from 'typeorm';

/** Token ledger for the assistant's model calls (free-tier limits). Timestamps are epoch milliseconds (bigint). */
export class AddAssistantTokenLedger1763500003000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE assistant_token_ledger (
      id SERIAL PRIMARY KEY, "atMs" bigint NOT NULL, reserved integer NOT NULL, actual integer,
      state varchar(16) NOT NULL CHECK (state IN ('reserved', 'done', 'failed')), "blockedUntilMs" bigint
    )`);
    await q.query('CREATE INDEX "IDX_assistant_token_ledger_at" ON assistant_token_ledger ("atMs")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE assistant_token_ledger');
  }
}
