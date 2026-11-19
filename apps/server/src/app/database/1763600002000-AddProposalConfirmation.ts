import { MigrationInterface, QueryRunner } from "typeorm";
/** Additive only. Uploading an artifact that registers this migration runs it on startup. */
export class AddProposalConfirmation1763600002000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE assistant_fixture_set (
   id uuid PRIMARY KEY, owner integer NOT NULL UNIQUE REFERENCES app_user(id),
   environment text NOT NULL CHECK(environment='seasonal-manager-dev'),
   version integer NOT NULL CHECK(version=3), enabled boolean NOT NULL DEFAULT false,
   binding jsonb NOT NULL CHECK(jsonb_typeof(binding)='object'), created_at bigint NOT NULL, UNIQUE(owner,id)
  )`);
    await q.query(`CREATE TABLE assistant_confirmation (
   id uuid PRIMARY KEY, owner integer NOT NULL REFERENCES app_user(id),
   fixture uuid NOT NULL REFERENCES assistant_fixture_set(id), conversation integer NOT NULL,
   draft uuid NOT NULL, revision integer NOT NULL CHECK(revision>=0 AND revision<=80),
   action text NOT NULL CHECK(action IN ('draft','active')), fingerprint char(64) NOT NULL,
   manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object' AND octet_length(manifest::text)<=65536), expires bigint NOT NULL, created_at bigint NOT NULL,
   receipt uuid, UNIQUE(owner,id), FOREIGN KEY(owner,fixture) REFERENCES assistant_fixture_set(owner,id)
  )`);
    await q.query(
      "CREATE INDEX assistant_confirmation_scope ON assistant_confirmation(owner,conversation,created_at DESC)",
    );
    await q.query(`CREATE TABLE assistant_receipt (
   id uuid PRIMARY KEY, owner integer NOT NULL REFERENCES app_user(id),
   fixture uuid NOT NULL REFERENCES assistant_fixture_set(id), conversation integer NOT NULL,
   draft uuid NOT NULL, revision integer NOT NULL, confirmation uuid NOT NULL UNIQUE,
   fingerprint char(64) NOT NULL, action text NOT NULL CHECK(action IN ('draft','active')),
   result jsonb NOT NULL CHECK(jsonb_typeof(result)='object'), created_at bigint NOT NULL,
   UNIQUE(owner,conversation,draft), UNIQUE(owner,id),
   FOREIGN KEY(owner,fixture) REFERENCES assistant_fixture_set(owner,id),
   FOREIGN KEY(owner,confirmation) REFERENCES assistant_confirmation(owner,id)
  )`);
    await q.query(
      "ALTER TABLE assistant_confirmation ADD CONSTRAINT assistant_confirmation_receipt FOREIGN KEY(owner,receipt) REFERENCES assistant_receipt(owner,id)",
    );
  }
  async down(q: QueryRunner) {
    const [r] = await q.query(
      "SELECT EXISTS(SELECT 1 FROM assistant_receipt) AS present",
    );
    if (r.present)
      throw Error(
        "Durable receipts exist. Explicit preservation/cleanup is required before rollback.",
      );
    await q.query(
      "ALTER TABLE assistant_confirmation DROP CONSTRAINT assistant_confirmation_receipt",
    );
    await q.query("DROP TABLE assistant_receipt");
    await q.query("DROP TABLE assistant_confirmation");
    await q.query("DROP TABLE assistant_fixture_set");
  }
}
