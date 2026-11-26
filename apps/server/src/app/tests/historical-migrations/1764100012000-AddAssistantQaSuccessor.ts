import type {MigrationInterface,QueryRunner} from 'typeorm';
/** Explicit source-only successor preparation. Not in automatic MIGRATIONS.
 * Old rows, migration records and the stopped diagnostic table are preserved. */
export class AddAssistantQaSuccessor1764100012000 implements MigrationInterface{
 async up(q:QueryRunner):Promise<void>{
  if((await q.query("SELECT name FROM migrations WHERE name='AddAssistantExplicitOperationsCampaign1764100011000'")).length!==1)throw Error('mechanical_predecessor_migration_required');
  if((await q.query('SELECT id FROM assistant_final18_qa_allowance WHERE enabled LIMIT 1')).length)throw Error('prior_qa_campaign_still_enabled');
  if((await q.query("SELECT to_regclass('assistant_action_diagnostic_allowance') AS t"))[0].t&&(await q.query('SELECT id FROM assistant_action_diagnostic_allowance WHERE enabled LIMIT 1')).length)throw Error('diagnostic_must_remain_closed');
  await q.query(`ALTER TABLE assistant_final18_qa_allowance DROP CONSTRAINT assistant_final18_qa_allowance_campaign_id_check;
   ALTER TABLE assistant_final18_qa_allowance ADD CONSTRAINT assistant_final18_qa_allowance_campaign_id_check CHECK(campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2','final18_typed_20261122_v3','final18_captured_20261122_v4','final18_prompt_repaired_20261122_v5','final18_evidence_scoped_20261122_v6','final18_intact_protocol_20261122_v7','final18_literal_evidence_20261122_v8','final18_mechanical_facts_20261123_v9','final18_explicit_operations_20261123_v10','final18_explicit_operations_20261125_v11'));
   ALTER TABLE assistant_final18_qa_allowance DROP CONSTRAINT assistant_final18_qa_allowance_max_reserved_check;
   ALTER TABLE assistant_final18_qa_allowance ADD CONSTRAINT assistant_final18_qa_allowance_max_reserved_check CHECK((campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2') AND max_reserved=72477) OR (campaign_id IN ('final18_typed_20261122_v3','final18_captured_20261122_v4','final18_prompt_repaired_20261122_v5','final18_evidence_scoped_20261122_v6') AND max_reserved=67005) OR (campaign_id='final18_intact_protocol_20261122_v7' AND max_reserved=75105) OR (campaign_id='final18_literal_evidence_20261122_v8' AND max_reserved=77121) OR (campaign_id='final18_mechanical_facts_20261123_v9' AND max_reserved=72351) OR (campaign_id='final18_explicit_operations_20261123_v10' AND max_reserved=75357) OR (campaign_id='final18_explicit_operations_20261125_v11' AND max_reserved=76059));
   ALTER TABLE assistant_final18_qa_allowance ALTER COLUMN max_reserved SET DEFAULT 76059;
   CREATE OR REPLACE FUNCTION assistant_final18_qa_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable_qa_allowance_delete';END IF;
    IF NEW.campaign_id IN ('final18_consumption_20261122','final18_strict_20261122_v2','final18_typed_20261122_v3','final18_captured_20261122_v4','final18_prompt_repaired_20261122_v5','final18_evidence_scoped_20261122_v6','final18_intact_protocol_20261122_v7','final18_literal_evidence_20261122_v8','final18_mechanical_facts_20261123_v9','final18_explicit_operations_20261123_v10') AND (TG_OP='INSERT' OR NEW.enabled) THEN RAISE EXCEPTION 'retired_qa_campaign';END IF;
    IF TG_OP='INSERT' AND NEW.enabled THEN RAISE EXCEPTION 'disabled_first_qa_allowance';END IF;
    IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'enabled') IS DISTINCT FROM (to_jsonb(OLD)-'enabled') THEN RAISE EXCEPTION 'immutable_qa_allowance';END IF;RETURN NEW;END $$;`);
 }
 async down():Promise<void>{throw Error('irreversible_qa_campaign_retirement_preserve_history');}
}
