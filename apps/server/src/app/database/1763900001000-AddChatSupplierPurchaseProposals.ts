import { MigrationInterface, QueryRunner } from "typeorm";
/** Chat-only state for the supplier and purchase lanes. No business tables or
 * existing messages are rewritten. Follows the customer-proposal conventions. */
export class AddChatSupplierPurchaseProposals1763900001000
  implements MigrationInterface
{
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `ALTER TABLE assistant_conversation DROP CONSTRAINT assistant_conversation_kind_check`,
    );
    await q.query(
      `ALTER TABLE assistant_conversation ADD CONSTRAINT assistant_conversation_kind_check CHECK(kind IN ('assistant','order_proposal','customer_proposal','supplier_proposal','purchase_proposal'))`,
    );
    await q.query(`CREATE TABLE assistant_supplier_proposal (
      "conversationId" integer PRIMARY KEY, "userId" integer NOT NULL,
      draft uuid NOT NULL, version integer NOT NULL CHECK(version=1),
      revision integer NOT NULL CHECK(revision BETWEEN 0 AND 9999),
      state jsonb NOT NULL CHECK(octet_length(state::text)<=16384),
      UNIQUE("userId","conversationId"),
      FOREIGN KEY("userId","conversationId") REFERENCES assistant_conversation("userId",id) ON DELETE CASCADE)`);
    await q.query(`CREATE TABLE assistant_supplier_proposal_turn (
      owner integer NOT NULL, conversation integer NOT NULL, key uuid NOT NULL,
      content text NOT NULL CHECK(length(content)<=2000),
      PRIMARY KEY(owner,conversation,key),
      FOREIGN KEY(owner,conversation) REFERENCES assistant_supplier_proposal("userId","conversationId") ON DELETE CASCADE)`);
    await q.query(`CREATE TABLE assistant_purchase_proposal (
      "conversationId" integer PRIMARY KEY, "userId" integer NOT NULL,
      draft uuid NOT NULL, version integer NOT NULL CHECK(version=1),
      revision integer NOT NULL CHECK(revision BETWEEN 0 AND 9999),
      state jsonb NOT NULL CHECK(octet_length(state::text)<=65536),
      UNIQUE("userId","conversationId"),
      FOREIGN KEY("userId","conversationId") REFERENCES assistant_conversation("userId",id) ON DELETE CASCADE)`);
    await q.query(`CREATE TABLE assistant_purchase_proposal_turn (
      owner integer NOT NULL, conversation integer NOT NULL, key uuid NOT NULL,
      content text NOT NULL CHECK(length(content)<=4000),
      PRIMARY KEY(owner,conversation,key),
      FOREIGN KEY(owner,conversation) REFERENCES assistant_purchase_proposal("userId","conversationId") ON DELETE CASCADE)`);
    // One durable receipt per proposal draft, any lane: idempotent replay and
    // post-crash recovery key on (owner,conversation,draft).
    await q.query(`CREATE TABLE assistant_lane_receipt (
      owner integer NOT NULL, conversation integer NOT NULL, draft uuid NOT NULL,
      lane text NOT NULL CHECK(lane IN ('supplier','purchase')),
      fingerprint char(64) NOT NULL, receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'),
      created_at bigint NOT NULL,
      PRIMARY KEY(owner,conversation,draft),
      FOREIGN KEY(owner,conversation) REFERENCES assistant_conversation("userId",id) ON DELETE CASCADE)`);
  }
  async down(q: QueryRunner): Promise<void> {
    const [{ present }] = await q.query(
      `SELECT EXISTS(SELECT 1 FROM assistant_conversation WHERE kind IN ('supplier_proposal','purchase_proposal'))
         OR EXISTS(SELECT 1 FROM assistant_supplier_proposal)
         OR EXISTS(SELECT 1 FROM assistant_purchase_proposal)
         OR EXISTS(SELECT 1 FROM assistant_lane_receipt) AS present`,
    );
    if (present)
      throw new Error(
        "supplier_purchase_drafts_require_preservation_before_rollback",
      );
    await q.query(`DROP TABLE assistant_lane_receipt`);
    await q.query(`DROP TABLE assistant_purchase_proposal_turn`);
    await q.query(`DROP TABLE assistant_purchase_proposal`);
    await q.query(`DROP TABLE assistant_supplier_proposal_turn`);
    await q.query(`DROP TABLE assistant_supplier_proposal`);
    await q.query(
      `ALTER TABLE assistant_conversation DROP CONSTRAINT assistant_conversation_kind_check`,
    );
    await q.query(
      `ALTER TABLE assistant_conversation ADD CONSTRAINT assistant_conversation_kind_check CHECK(kind IN ('assistant','order_proposal','customer_proposal'))`,
    );
  }
}
