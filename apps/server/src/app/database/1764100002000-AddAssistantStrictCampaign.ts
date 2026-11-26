import {MigrationInterface,QueryRunner} from 'typeorm';
/** Add one named successor campaign. Preserve the original migration, rows,
 * unique payload index and immutable metadata; do not renew an old grant. */
export class AddAssistantStrictCampaign1764100002000 implements MigrationInterface {
 async up(q:QueryRunner){
  await q.query(`DO $$ BEGIN IF EXISTS(SELECT 1 FROM assistant_final18_qa_allowance WHERE campaign_id='final18_consumption_20261122' AND enabled) THEN RAISE EXCEPTION 'legacy_qa_campaign_still_enabled';END IF;END $$`);
  await q.query(`ALTER TABLE assistant_final18_qa_allowance DROP CONSTRAINT assistant_final18_qa_allowance_campaign_id_check;
   ALTER TABLE assistant_final18_qa_allowance ADD CONSTRAINT assistant_final18_qa_allowance_campaign_id_check CHECK(campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2'));
   CREATE OR REPLACE FUNCTION assistant_final18_qa_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF NEW.campaign_id='final18_consumption_20261122' AND NEW.enabled THEN RAISE EXCEPTION 'retired_qa_campaign';END IF;
    IF (to_jsonb(NEW)-'enabled') IS DISTINCT FROM (to_jsonb(OLD)-'enabled') THEN RAISE EXCEPTION 'immutable_qa_allowance';END IF;RETURN NEW;END $$;`);
 }
 async down(){throw new Error('irreversible_qa_campaign_retirement_preserve_history');}
}
