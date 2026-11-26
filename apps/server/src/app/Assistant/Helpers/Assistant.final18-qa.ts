import {createHash} from 'crypto';
export const FINAL18_LEGACY_CAMPAIGN='final18_consumption_20261122';
export const FINAL18_CAMPAIGN='final18_strict_20261122_v2';
export const FINAL18_WINDOW_MS=1800000;
export const FINAL18_CEILING=190000;
export const FINAL18_RESERVED=72477;
export const FINAL18_MAX_CALLS=18;
export const FINAL18_ROSTER_SHA256='1d76875a7810289bc9098a20e94ba799e9eef4976983061afa33b5f69ba299d3';
// Generated from frozen final18-hebrew-frozen-0758.json, SHA256 c8b02e72e353f5971353e74ad20eb439785cc23027c42ddf0ae0dee39c6b16f6.
export const FINAL18_ROSTER=[{"cell":"01","payloadSha256":"641e62907a7c793709a00b64fec1d17e2931a34cf1a4d9614b20ea71540232a0","tokens":4017},{"cell":"02","payloadSha256":"da4338db45f1fc51764b00b090fe38092e971665d8afe0cd677f7b287099ec9b","tokens":4135},{"cell":"03","payloadSha256":"25abf411b0758aa4090acc644ed101f06da87a9e4f534b0f0c29d61dfbc4769e","tokens":4009},{"cell":"04","payloadSha256":"cf3389b965abc9b9c598419f4de9f5dafac38a72df288832d51fb4740530ac8f","tokens":3981},{"cell":"05","payloadSha256":"0f98a7603906ff1859069614527e229dfaa3561ff8213d2bdfc819fa5e8e56aa","tokens":4001},{"cell":"06","payloadSha256":"65ff4502d0a4bae47fa240e45e801ce35476083734aafabb580443337cb5f254","tokens":3973},{"cell":"07","payloadSha256":"8e640ddad7e99a42e105886b7d0026cb41a4764c3235a846fdf493e794bc8d48","tokens":4063},{"cell":"08","payloadSha256":"fff1340097db8f5dfd5cb4be5ea84b0183dc1b1529ac22c8eea25f2c3d9bfb7f","tokens":3981},{"cell":"09","payloadSha256":"1a6f592331515f48e476a04de6309586d7ff7b52677b1d5a540fdb5962d52983","tokens":4004},{"cell":"10","payloadSha256":"bec8d76cb5a33037b62b5d1b269f5058f0898e17c6fb841341f6d638eeb347a1","tokens":4008},{"cell":"11","payloadSha256":"96f1a6eb9589cd5f3f93541a2bdabe5f465c0c92b57cf8aa8e710abd8a6b55ca","tokens":4055},{"cell":"12","payloadSha256":"aebd91915c5dcafef2ab6a05585207aa2545f41a36c54d55b3aafce25f717d21","tokens":4065},{"cell":"13","payloadSha256":"66c362f33b782a1f8aa8e17fb31b94b21776ec6a819abd523e00d84fd86efb1e","tokens":4094},{"cell":"14","payloadSha256":"e0775aaf78e4974af1dec34b756180d0605eb06497bbb397471cd8c2d194a072","tokens":4059},{"cell":"15","payloadSha256":"b85eae80db416348f0c814071fe637da2eaab4170bc779dedb5390678012bee6","tokens":4059},{"cell":"16","payloadSha256":"efdefbc4f73337dd6d941f3c7f6b563a3d61a0d7fefe5dd124be703bf398fb98","tokens":3937},{"cell":"17","payloadSha256":"d54dc482f2df89a4741d4182e031c74e4f079b189eeb7aed3a5dcc99925143af","tokens":4062},{"cell":"18","payloadSha256":"022934097a10b6727039aef0c3b81fe3bcc45734413415809e018f3c8754a97f","tokens":3974}] as const;
export const payloadSha256=(text:string)=>createHash('sha256').update(JSON.stringify({message:text})).digest('hex');
export interface Final18Reservation {allowanceId:string;ownerId:number;conversationId:number;payloadSha256:string}
export const LEDGER_HISTORY_COLUMNS='id,"atMs",reserved,actual,state,"blockedUntilMs",campaign_id';
export const ledgerHistorySha256=(rows:unknown[])=>createHash('sha256').update(JSON.stringify(rows)).digest('hex');
export const FINAL18_QA_DDL=`CREATE TABLE assistant_final18_qa_allowance(
 id uuid PRIMARY KEY,enabled boolean NOT NULL DEFAULT false,
 site text NOT NULL CHECK(site='seasonal-manager-dev'),owner integer NOT NULL REFERENCES app_user(id) CHECK(owner=11),
 campaign_id varchar(100) NOT NULL UNIQUE CHECK(campaign_id='final18_consumption_20261122'),
 free boolean NOT NULL DEFAULT false,zdr boolean NOT NULL DEFAULT false,
 since_ms bigint NOT NULL,until_ms bigint NOT NULL CHECK(until_ms>since_ms AND until_ms-since_ms<=1800000),
 shared_ceiling integer NOT NULL DEFAULT 190000 CHECK(shared_ceiling=190000),
 max_attempts integer NOT NULL DEFAULT 18 CHECK(max_attempts=18),max_reserved integer NOT NULL DEFAULT 72477 CHECK(max_reserved=72477),
 roster_sha256 char(64) NOT NULL CHECK(roster_sha256~'^[a-f0-9]{64}$'),
 conversations integer[] NOT NULL CHECK(cardinality(conversations)=18),
 baseline_last_id integer NOT NULL CHECK(baseline_last_id>0),baseline_count integer NOT NULL CHECK(baseline_count BETWEEN 1 AND 10000),
 baseline_sha256 char(64) NOT NULL CHECK(baseline_sha256~'^[a-f0-9]{64}$'),
 approval_source text NOT NULL CHECK(length(approval_source)>0));
 CREATE FUNCTION assistant_final18_qa_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (to_jsonb(NEW)-'enabled') IS DISTINCT FROM (to_jsonb(OLD)-'enabled') THEN RAISE EXCEPTION 'immutable_qa_allowance'; END IF;RETURN NEW;END $$;
 CREATE TRIGGER assistant_final18_qa_immutable BEFORE UPDATE ON assistant_final18_qa_allowance FOR EACH ROW EXECUTE FUNCTION assistant_final18_qa_immutable();
 ALTER TABLE assistant_token_ledger ADD COLUMN qa_allowance_id uuid REFERENCES assistant_final18_qa_allowance(id),ADD COLUMN qa_payload_sha256 char(64);
 CREATE UNIQUE INDEX assistant_final18_payload_once ON assistant_token_ledger(campaign_id,qa_payload_sha256) WHERE qa_payload_sha256 IS NOT NULL;`;
/** Pure shape/time/roster check. The ledger additionally locks and validates
 * the actual registered row, owned conversation and immutable history prefix.
 * No constructor, migration, HTTP route or environment flag creates a grant.
 */
export function final18RowAllows(r:Record<string,any>|undefined,q:Final18Reservation,now:number,env:NodeJS.ProcessEnv=process.env):boolean{
 const index=FINAL18_ROSTER.findIndex(entry=>entry.payloadSha256===q.payloadSha256);
 return !!r&&env.SITE_NAME==='seasonal-manager-dev'&&env.ASSISTANT_FINAL18_QA_ENABLED==='1'&&q.ownerId===11&&r.owner===11&&r.id===q.allowanceId&&r.enabled===true&&r.free===true&&r.zdr===true&&r.site==='seasonal-manager-dev'&&r.campaign_id===FINAL18_CAMPAIGN&&r.roster_sha256===FINAL18_ROSTER_SHA256&&Number(r.shared_ceiling)===FINAL18_CEILING&&Number(r.max_attempts)===FINAL18_MAX_CALLS&&Number(r.max_reserved)===FINAL18_RESERVED&&Number.isSafeInteger(Number(r.since_ms))&&Number.isSafeInteger(Number(r.until_ms))&&Number(r.since_ms)>0&&Number(r.until_ms)>Number(r.since_ms)&&Number(r.until_ms)-Number(r.since_ms)<=FINAL18_WINDOW_MS&&now>=Number(r.since_ms)&&now<Number(r.until_ms)&&index>=0&&Array.isArray(r.conversations)&&r.conversations.length===18&&new Set(r.conversations).size===18&&r.conversations.every((id:unknown)=>Number.isSafeInteger(id)&&Number(id)>0)&&r.conversations[index]===q.conversationId&&Number.isSafeInteger(Number(r.baseline_last_id))&&Number(r.baseline_last_id)>0&&Number.isSafeInteger(Number(r.baseline_count))&&Number(r.baseline_count)>0&&Number(r.baseline_count)<=10000&&/^[a-f0-9]{64}$/.test(r.baseline_sha256)&&typeof r.approval_source==='string'&&!!r.approval_source.trim();
}
