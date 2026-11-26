import {MigrationInterface,QueryRunner} from 'typeorm';
/** One additive named successor. The two original grants, their immutable
 * metadata and every charged attempt remain historical records forever. */
export class AddAssistantTypedCampaign1764100003000 implements MigrationInterface {
 async up(q:QueryRunner){
  await q.query(`DO $$ BEGIN IF EXISTS(SELECT 1 FROM assistant_final18_qa_allowance WHERE campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2') AND enabled) THEN RAISE EXCEPTION 'prior_qa_campaign_still_enabled';END IF;END $$`);
  await q.query(`ALTER TABLE assistant_final18_qa_allowance DROP CONSTRAINT assistant_final18_qa_allowance_campaign_id_check;
   ALTER TABLE assistant_final18_qa_allowance ADD CONSTRAINT assistant_final18_qa_allowance_campaign_id_check CHECK(campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2','final18_typed_20261122_v3'));
   ALTER TABLE assistant_final18_qa_allowance DROP CONSTRAINT assistant_final18_qa_allowance_max_reserved_check;
   ALTER TABLE assistant_final18_qa_allowance ALTER COLUMN max_reserved SET DEFAULT 67005;
   ALTER TABLE assistant_final18_qa_allowance ADD CONSTRAINT assistant_final18_qa_allowance_max_reserved_check CHECK((campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2') AND max_reserved=72477) OR (campaign_id='final18_typed_20261122_v3' AND max_reserved=67005));
   CREATE OR REPLACE FUNCTION assistant_final18_qa_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable_qa_allowance_delete';END IF;
    IF NEW.campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2') AND (TG_OP='INSERT' OR NEW.enabled) THEN RAISE EXCEPTION 'retired_qa_campaign';END IF;
    IF TG_OP='INSERT' AND NEW.enabled THEN RAISE EXCEPTION 'disabled_first_qa_allowance';END IF;
    IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'enabled') IS DISTINCT FROM (to_jsonb(OLD)-'enabled') THEN RAISE EXCEPTION 'immutable_qa_allowance';END IF;RETURN NEW;END $$;
   DROP TRIGGER assistant_final18_qa_immutable ON assistant_final18_qa_allowance;
   CREATE TRIGGER assistant_final18_qa_immutable BEFORE INSERT OR UPDATE OR DELETE ON assistant_final18_qa_allowance FOR EACH ROW EXECUTE FUNCTION assistant_final18_qa_immutable();`);
 }
 async down(){throw new Error('irreversible_qa_campaign_retirement_preserve_history');}
}
