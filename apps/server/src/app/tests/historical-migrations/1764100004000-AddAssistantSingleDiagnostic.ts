import type {MigrationInterface,QueryRunner} from 'typeorm';
import {SINGLE_DIAGNOSTIC_ID,SINGLE_DIAGNOSTIC_TOKENS,SINGLE_DIAGNOSTIC_WINDOW_MS,SINGLE_DIAGNOSTIC_SHARED_CEILING,SINGLE_DIAGNOSTIC_PAYLOAD_SHA256,SINGLE_DIAGNOSTIC_REQUEST_SHA256} from '../../Assistant/Helpers/Assistant.single-diagnostic';
/** Explicit opt-in migration definition only. Intentionally NOT in MIGRATIONS:
 * ordinary application startup/deploy must not apply diagnostic preparation. */
export class AddAssistantSingleDiagnostic1764100004000 implements MigrationInterface{
 async up(q:QueryRunner):Promise<void>{
  await q.query(`CREATE TABLE assistant_action_diagnostic_allowance(
   id uuid PRIMARY KEY,enabled boolean NOT NULL DEFAULT false,activated boolean NOT NULL DEFAULT false,CHECK(NOT enabled OR activated),
   site text NOT NULL CHECK(site='seasonal-manager-dev'),owner integer NOT NULL CHECK(owner=11),
   campaign_id text NOT NULL UNIQUE CHECK(campaign_id='${SINGLE_DIAGNOSTIC_ID}'),
   free boolean NOT NULL CHECK(free),zdr boolean NOT NULL CHECK(zdr),
   since_ms bigint NOT NULL CHECK(since_ms>0),until_ms bigint NOT NULL,
   CHECK(until_ms>since_ms AND until_ms-since_ms<=${SINGLE_DIAGNOSTIC_WINDOW_MS}),
   max_attempts integer NOT NULL DEFAULT 1 CHECK(max_attempts=1),
   max_reserved integer NOT NULL DEFAULT ${SINGLE_DIAGNOSTIC_TOKENS} CHECK(max_reserved=${SINGLE_DIAGNOSTIC_TOKENS}),
   shared_ceiling integer NOT NULL DEFAULT ${SINGLE_DIAGNOSTIC_SHARED_CEILING} CHECK(shared_ceiling=${SINGLE_DIAGNOSTIC_SHARED_CEILING}),
   payload_sha256 text NOT NULL CHECK(payload_sha256='${SINGLE_DIAGNOSTIC_PAYLOAD_SHA256}'),
   request_sha256 text NOT NULL CHECK(request_sha256='${SINGLE_DIAGNOSTIC_REQUEST_SHA256}'),
   conversation integer NOT NULL CHECK(conversation>0),FOREIGN KEY(owner,conversation) REFERENCES assistant_conversation("userId",id),
   baseline_last_id integer NOT NULL CHECK(baseline_last_id>0),baseline_count integer NOT NULL CHECK(baseline_count>0 AND baseline_count<=10000),
   baseline_sha256 text NOT NULL CHECK(baseline_sha256 ~ '^[a-f0-9]{64}$'),
   approval_source text NOT NULL CHECK(length(trim(approval_source))>0),
   cleanup_ref text NOT NULL CHECK(length(cleanup_ref)>0 AND length(cleanup_ref)<=300),
   cleanup_due_ms bigint NOT NULL CHECK(cleanup_due_ms>since_ms AND cleanup_due_ms<=until_ms))`);
  await q.query(`CREATE FUNCTION guard_single_action_diagnostic() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE v_now bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;v_charge numeric;BEGIN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'immutable_single_diagnostic_delete'; END IF;
   IF TG_OP='INSERT' AND (NEW.enabled OR NEW.activated) THEN RAISE EXCEPTION 'single_diagnostic_disabled_first'; END IF;
   IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'enabled'-'activated') IS DISTINCT FROM (to_jsonb(OLD)-'enabled'-'activated') THEN RAISE EXCEPTION 'immutable_single_diagnostic'; END IF;
   IF TG_OP='UPDATE' THEN
    IF NEW.activated IS DISTINCT FROM OLD.activated THEN RAISE EXCEPTION 'immutable_single_diagnostic_activation'; END IF;
    IF NEW.enabled AND NOT OLD.enabled THEN IF OLD.activated THEN RAISE EXCEPTION 'single_diagnostic_closed'; END IF;NEW.activated=true;END IF;
   END IF;
   IF NEW.enabled THEN
    IF EXISTS(SELECT 1 FROM assistant_token_ledger WHERE state='reserved') THEN RAISE EXCEPTION 'single_diagnostic_inflight'; END IF;
    SELECT COALESCE(SUM(CASE WHEN state='done' THEN COALESCE(actual,reserved) ELSE reserved END),0) INTO v_charge FROM assistant_token_ledger WHERE "atMs">v_now-86400000;
    IF v_charge+${SINGLE_DIAGNOSTIC_TOKENS}>${SINGLE_DIAGNOSTIC_SHARED_CEILING} THEN RAISE EXCEPTION 'single_diagnostic_shared_day_headroom'; END IF;
    IF EXISTS(SELECT 1 FROM assistant_final18_qa_allowance WHERE enabled) THEN RAISE EXCEPTION 'historical_qa_must_remain_closed'; END IF;
    IF EXISTS(SELECT 1 FROM assistant_token_ledger WHERE campaign_id='${SINGLE_DIAGNOSTIC_ID}') THEN RAISE EXCEPTION 'single_diagnostic_consumed'; END IF;
   END IF;RETURN NEW;
  END $$`);
  await q.query('CREATE TRIGGER guard_single_action_diagnostic BEFORE INSERT OR UPDATE OR DELETE ON assistant_action_diagnostic_allowance FOR EACH ROW EXECUTE FUNCTION guard_single_action_diagnostic()');
 }
 async down():Promise<void>{throw Error('preserve_single_diagnostic_history');}
}
