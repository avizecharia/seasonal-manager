import {FINAL18_CAMPAIGN as FINAL18_V5_CAMPAIGN,FINAL18_RETIRED_CAMPAIGNS as PRIOR_RETIRED,FINAL18_ROSTER,FINAL18_ROSTER_SHA256,FINAL18_WINDOW_MS,FINAL18_CEILING,FINAL18_RESERVED,FINAL18_MAX_CALLS} from './Assistant.final18-v5-qa';
import type {Final18Reservation} from './Assistant.final18-v5-qa';
export {FINAL18_V5_CAMPAIGN,FINAL18_ROSTER,FINAL18_ROSTER_SHA256,FINAL18_WINDOW_MS,FINAL18_CEILING,FINAL18_RESERVED,FINAL18_MAX_CALLS};
export {FINAL18_V4_CAMPAIGN,FINAL18_V3_CAMPAIGN,FINAL18_V2_CAMPAIGN,FINAL18_LEGACY_CAMPAIGN,payloadSha256,LEDGER_HISTORY_COLUMNS,ledgerHistorySha256} from './Assistant.final18-v5-qa';
export type {Final18Reservation} from './Assistant.final18-v5-qa';
export const FINAL18_RETIRED_CAMPAIGNS:readonly string[]=[...PRIOR_RETIRED,FINAL18_V5_CAMPAIGN];
export const FINAL18_CAMPAIGN='final18_evidence_scoped_20261122_v6';
/** Only the campaign identity changes. The frozen typed roster, semantic cases,
 * acceptance rules, 18 attempts, 67005 reservation and 30-minute window do not. */
export function final18RowAllows(r:Record<string,any>|undefined,q:Final18Reservation,now:number,env:NodeJS.ProcessEnv=process.env):boolean{
 const index=FINAL18_ROSTER.findIndex(entry=>entry.payloadSha256===q.payloadSha256);
 return !!r&&env.SITE_NAME==='seasonal-manager-dev'&&env.ASSISTANT_FINAL18_QA_ENABLED==='1'&&q.ownerId===11&&r.owner===11&&r.id===q.allowanceId&&r.enabled===true&&r.free===true&&r.zdr===true&&r.site==='seasonal-manager-dev'&&r.campaign_id===FINAL18_CAMPAIGN&&r.roster_sha256===FINAL18_ROSTER_SHA256&&Number(r.shared_ceiling)===FINAL18_CEILING&&Number(r.max_attempts)===FINAL18_MAX_CALLS&&Number(r.max_reserved)===FINAL18_RESERVED&&Number.isSafeInteger(Number(r.since_ms))&&Number.isSafeInteger(Number(r.until_ms))&&Number(r.since_ms)>0&&Number(r.until_ms)>Number(r.since_ms)&&Number(r.until_ms)-Number(r.since_ms)<=FINAL18_WINDOW_MS&&now>=Number(r.since_ms)&&now<Number(r.until_ms)&&index>=0&&Array.isArray(r.conversations)&&r.conversations.length===18&&new Set(r.conversations).size===18&&r.conversations.every((id:unknown)=>Number.isSafeInteger(id)&&Number(id)>0)&&r.conversations[index]===q.conversationId&&Number.isSafeInteger(Number(r.baseline_last_id))&&Number(r.baseline_last_id)>0&&Number.isSafeInteger(Number(r.baseline_count))&&Number(r.baseline_count)>0&&Number(r.baseline_count)<=10000&&/^[a-f0-9]{64}$/.test(r.baseline_sha256)&&typeof r.approval_source==='string'&&!!r.approval_source.trim();
}
