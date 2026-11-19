import { MigrationInterface, QueryRunner } from "typeorm";
/** Customer draft storage only. Registered for the approved dev rollout. */
export class AddCustomerProposal1763600003000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE assistant_conversation DROP CONSTRAINT assistant_conversation_kind_check`);
    await q.query(`ALTER TABLE assistant_conversation ADD CONSTRAINT assistant_conversation_kind_check CHECK(kind IN ('assistant','order_proposal','customer_proposal'))`);
    await q.query(`ALTER TABLE assistant_conversation ADD CONSTRAINT assistant_conversation_owner_id UNIQUE("userId",id)`);
    await q.query(`CREATE TABLE assistant_customer_fixture (
      id uuid PRIMARY KEY, owner integer NOT NULL REFERENCES app_user(id),
      environment text NOT NULL CHECK(environment='seasonal-manager-dev'),
      version integer NOT NULL CHECK(version=1), enabled boolean NOT NULL DEFAULT false,
      expected_email text NOT NULL, binding jsonb NOT NULL CHECK(octet_length(binding::text)<=65536), UNIQUE(owner,id))`);
    await q.query(`CREATE TABLE assistant_customer_proposal (
      "conversationId" integer PRIMARY KEY, "userId" integer NOT NULL,
      draft uuid NOT NULL, version integer NOT NULL CHECK(version=1),
      revision integer NOT NULL CHECK(revision BETWEEN 0 AND 80),
      fixture uuid NOT NULL, state jsonb NOT NULL CHECK(octet_length(state::text)<=8192),
      UNIQUE("userId","conversationId"),
      FOREIGN KEY("userId","conversationId") REFERENCES assistant_conversation("userId",id) ON DELETE CASCADE,
      FOREIGN KEY("userId",fixture) REFERENCES assistant_customer_fixture(owner,id))`);
    await q.query(`CREATE TABLE assistant_customer_proposal_turn (
      owner integer NOT NULL, conversation integer NOT NULL, key uuid NOT NULL,
      content text NOT NULL CHECK(length(content)<=800), PRIMARY KEY(owner,conversation,key),
      FOREIGN KEY(owner,conversation) REFERENCES assistant_customer_proposal("userId","conversationId") ON DELETE CASCADE)`);
  }
  async down(q: QueryRunner) {
    const [{ present }] = await q.query(`SELECT EXISTS(SELECT 1 FROM assistant_conversation WHERE kind='customer_proposal') OR EXISTS(SELECT 1 FROM assistant_customer_proposal) AS present`);
    if (present) throw new Error("customer_drafts_require_preservation_before_rollback");
    await q.query(`DROP TABLE assistant_customer_proposal_turn`);
    await q.query(`DROP TABLE assistant_customer_proposal`);
    await q.query(`DROP TABLE assistant_customer_fixture`);
    await q.query(`ALTER TABLE assistant_conversation DROP CONSTRAINT assistant_conversation_owner_id`);
    await q.query(`ALTER TABLE assistant_conversation DROP CONSTRAINT assistant_conversation_kind_check`);
    await q.query(`ALTER TABLE assistant_conversation ADD CONSTRAINT assistant_conversation_kind_check CHECK(kind IN ('assistant','order_proposal'))`);
  }
}
