import { MigrationInterface, QueryRunner } from "typeorm";
/** Chat-only state. No business tables or existing messages are rewritten. */
export class AddChatOrderProposal1763600001000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE assistant_conversation ADD COLUMN kind varchar(24) NOT NULL DEFAULT 'assistant' CHECK (kind IN ('assistant','order_proposal'))`,
    );
    await q.query(`CREATE TABLE assistant_order_proposal (
   "conversationId" integer PRIMARY KEY REFERENCES assistant_conversation(id) ON DELETE CASCADE,
   "userId" integer NOT NULL, "draftId" uuid NOT NULL, "catalogVersion" integer NOT NULL,
   revision integer NOT NULL DEFAULT 0, state jsonb NOT NULL
  )`);
    await q.query(`CREATE TABLE assistant_proposal_turn (
   "conversationId" integer NOT NULL REFERENCES assistant_order_proposal("conversationId") ON DELETE CASCADE,
   "clientMessageId" uuid NOT NULL, "userId" integer NOT NULL, content text NOT NULL,
   PRIMARY KEY ("conversationId","clientMessageId")
  )`);
  }
  async down(q: QueryRunner): Promise<void> {
    const rows = await q.query(
      "SELECT id FROM assistant_conversation WHERE kind='order_proposal' LIMIT 1",
    );
    if (rows.length)
      throw new Error(
        "Proposal conversations exist. Preserve or explicitly remove them before reverting this migration.",
      );
    await q.query("DROP TABLE assistant_proposal_turn");
    await q.query("DROP TABLE assistant_order_proposal");
    await q.query("ALTER TABLE assistant_conversation DROP COLUMN kind");
  }
}
