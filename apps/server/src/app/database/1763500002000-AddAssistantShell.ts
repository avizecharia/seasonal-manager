import { MigrationInterface, QueryRunner } from 'typeorm';

/** Assistant chat history. Timestamps are epoch milliseconds (bigint). Ordered after the numeric-date (…000) and security (…001) migrations. */
export class AddAssistantShell1763500002000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE assistant_conversation (
      id SERIAL PRIMARY KEY, "userId" integer NOT NULL, title varchar(80) NOT NULL DEFAULT '',
      "createdAt" bigint NOT NULL, "updatedAt" bigint NOT NULL
    )`);
    await q.query('CREATE INDEX "IDX_assistant_conversation_user_updated" ON assistant_conversation ("userId", "updatedAt" DESC)');
    await q.query(`CREATE TABLE assistant_message (
      id SERIAL PRIMARY KEY, "userId" integer NOT NULL,
      "conversationId" integer NOT NULL REFERENCES assistant_conversation(id) ON DELETE CASCADE,
      role varchar(16) NOT NULL CHECK (role IN ('user', 'assistant')),
      content text NOT NULL, "clientMessageId" uuid NOT NULL, "createdAt" bigint NOT NULL
    )`);
    await q.query('CREATE UNIQUE INDEX "IDX_assistant_message_turn" ON assistant_message ("conversationId", "clientMessageId", role)');
    await q.query('CREATE INDEX "IDX_assistant_message_conversation" ON assistant_message ("conversationId", id)');
    await q.query(`CREATE TABLE assistant_turn_claim (
      "conversationId" integer NOT NULL REFERENCES assistant_conversation(id) ON DELETE CASCADE,
      "clientMessageId" uuid NOT NULL, "userId" integer NOT NULL, "claimedAt" bigint NOT NULL, "ownerToken" uuid NOT NULL,
      PRIMARY KEY ("conversationId", "clientMessageId")
    )`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE assistant_turn_claim');
    await q.query('DROP TABLE assistant_message');
    await q.query('DROP TABLE assistant_conversation');
  }
}
