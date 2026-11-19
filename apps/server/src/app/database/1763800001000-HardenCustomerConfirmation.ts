import { MigrationInterface, QueryRunner } from 'typeorm';
/** Receipt evidence survives chat deletion. No customer deletion or data reset. */
export class HardenCustomerConfirmation1763800001000 implements MigrationInterface {
  async up(q:QueryRunner) {
    await q.query(`ALTER TABLE assistant_customer_receipt ADD COLUMN fingerprint char(64), ADD COLUMN draft uuid, ADD COLUMN fixture uuid`);
    await q.query(`UPDATE assistant_customer_receipt r SET fingerprint=c.fingerprint,draft=c.draft,fixture=p.fixture FROM assistant_customer_confirmation c JOIN assistant_customer_proposal p ON p."conversationId"=c.conversation AND p."userId"=c.owner WHERE r.confirmation=c.id`);
    await q.query(`ALTER TABLE assistant_customer_receipt ALTER COLUMN fingerprint SET NOT NULL, ALTER COLUMN draft SET NOT NULL, ALTER COLUMN fixture SET NOT NULL`);
    await q.query(`ALTER TABLE assistant_customer_receipt DROP CONSTRAINT assistant_customer_receipt_owner_conversation_fkey, DROP CONSTRAINT assistant_customer_receipt_confirmation_fkey`);
    await q.query(`CREATE TABLE assistant_customer_save_fixture (
      id uuid PRIMARY KEY, owner integer NOT NULL CHECK(owner<>11), proposal_fixture uuid NOT NULL,
      environment text NOT NULL CHECK(environment='seasonal-manager-dev'), expected_email text NOT NULL,
      enabled boolean NOT NULL DEFAULT false, since_ms bigint NOT NULL, until_ms bigint NOT NULL,
      max_saves integer NOT NULL CHECK(max_saves BETWEEN 1 AND 3),
      CHECK(until_ms>since_ms AND until_ms-since_ms<=1200000),
      UNIQUE(owner,id), FOREIGN KEY(owner,proposal_fixture) REFERENCES assistant_customer_fixture(owner,id))`);
  }
  async down(q:QueryRunner) {
    const [{n}]=await q.query('SELECT (SELECT count(*) FROM assistant_customer_receipt)+(SELECT count(*) FROM assistant_customer_save_fixture) AS n');
    if(Number(n))throw Error('customer_save_evidence_requires_preservation');
    await q.query('DROP TABLE assistant_customer_save_fixture');
    await q.query('ALTER TABLE assistant_customer_receipt DROP COLUMN fingerprint,DROP COLUMN draft,DROP COLUMN fixture');
    await q.query(`ALTER TABLE assistant_customer_receipt ADD FOREIGN KEY(owner,conversation) REFERENCES assistant_customer_proposal("userId","conversationId") ON DELETE CASCADE, ADD FOREIGN KEY(confirmation) REFERENCES assistant_customer_confirmation(id)`);
  }
}
