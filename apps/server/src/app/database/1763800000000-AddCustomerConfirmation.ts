import { MigrationInterface, QueryRunner } from 'typeorm';
/** Additive, default-inert storage for deterministic customer confirmation. */
export class AddCustomerConfirmation1763800000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE assistant_customer_confirmation (
      id uuid PRIMARY KEY, owner integer NOT NULL, conversation integer NOT NULL,
      draft uuid NOT NULL, revision integer NOT NULL CHECK(revision BETWEEN 0 AND 80),
      fingerprint char(64) NOT NULL, fields jsonb NOT NULL, expires bigint NOT NULL,
      created_at bigint NOT NULL,
      FOREIGN KEY(owner,conversation) REFERENCES assistant_customer_proposal("userId","conversationId") ON DELETE CASCADE)`);
    await q.query(`CREATE INDEX assistant_customer_confirmation_scope ON assistant_customer_confirmation(owner,conversation)`);
    await q.query(`CREATE TABLE assistant_customer_receipt (
      owner integer NOT NULL, conversation integer NOT NULL, confirmation uuid NOT NULL UNIQUE,
      customer integer NOT NULL, result jsonb NOT NULL, created_at bigint NOT NULL,
      PRIMARY KEY(owner,conversation),
      FOREIGN KEY(owner,conversation) REFERENCES assistant_customer_proposal("userId","conversationId") ON DELETE CASCADE,
      FOREIGN KEY(confirmation) REFERENCES assistant_customer_confirmation(id))`);
  }
  async down(q: QueryRunner) {
    const [{ present }] = await q.query('SELECT EXISTS(SELECT 1 FROM assistant_customer_confirmation) OR EXISTS(SELECT 1 FROM assistant_customer_receipt) AS present');
    if (present) throw new Error('customer_confirmations_require_preservation_before_rollback');
    await q.query('DROP TABLE assistant_customer_receipt');
    await q.query('DROP TABLE assistant_customer_confirmation');
  }
}
