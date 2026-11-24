import type {Final18Reservation} from './Assistant.final18-v3-qa';
export type SingleDiagnosticReservation=Final18Reservation;
export const SINGLE_DIAGNOSTIC_ID='action_diagnostic_20261122_once';
export const SINGLE_DIAGNOSTIC_TOKENS=3713;
export const SINGLE_DIAGNOSTIC_WINDOW_MS=180000;
export const SINGLE_DIAGNOSTIC_SHARED_CEILING=190000;
export const SINGLE_DIAGNOSTIC_PAYLOAD_SHA256='641e62907a7c793709a00b64fec1d17e2931a34cf1a4d9614b20ea71540232a0';
export const SINGLE_DIAGNOSTIC_REQUEST_SHA256='dee5d226828229bdd42efd3a0e2d73400c928a189462047257a1abed6993802e';
/** One fixed failed synthetic cell only. No request or grant is created here. */
export function singleDiagnosticRowAllows(r:Record<string,any>|undefined,q:SingleDiagnosticReservation,now:number,env:NodeJS.ProcessEnv=process.env):boolean{
 return !!r&&env.SITE_NAME==='seasonal-manager-dev'&&env.ASSISTANT_SINGLE_DIAGNOSTIC_ENABLED==='1'&&env.ASSISTANT_FINAL18_QA_ENABLED==='1'&&env.ASSISTANT_REAL_ACTIONS_ENABLED!=='1'&&env.ASSISTANT_SAVE_ENABLED!=='1'&&q.ownerId===11&&r.owner===11&&r.id===q.allowanceId&&r.enabled===true&&r.activated===true&&r.free===true&&r.zdr===true&&r.site==='seasonal-manager-dev'&&r.campaign_id===SINGLE_DIAGNOSTIC_ID&&r.payload_sha256===SINGLE_DIAGNOSTIC_PAYLOAD_SHA256&&q.payloadSha256===SINGLE_DIAGNOSTIC_PAYLOAD_SHA256&&r.request_sha256===SINGLE_DIAGNOSTIC_REQUEST_SHA256&&r.conversation===q.conversationId&&Number.isSafeInteger(r.conversation)&&r.conversation>0&&Number(r.max_attempts)===1&&Number(r.max_reserved)===SINGLE_DIAGNOSTIC_TOKENS&&Number(r.shared_ceiling)===SINGLE_DIAGNOSTIC_SHARED_CEILING&&Number.isSafeInteger(Number(r.since_ms))&&Number.isSafeInteger(Number(r.until_ms))&&Number(r.since_ms)>0&&Number(r.until_ms)>Number(r.since_ms)&&Number(r.until_ms)-Number(r.since_ms)<=SINGLE_DIAGNOSTIC_WINDOW_MS&&now>=Number(r.since_ms)&&now<Number(r.until_ms)&&Number.isSafeInteger(Number(r.cleanup_due_ms))&&Number(r.cleanup_due_ms)<=Number(r.until_ms)&&now<Number(r.cleanup_due_ms)&&typeof r.cleanup_ref==='string'&&r.cleanup_ref.length>0&&r.cleanup_ref.length<=300&&Number.isSafeInteger(Number(r.baseline_last_id))&&Number(r.baseline_last_id)>0&&Number.isSafeInteger(Number(r.baseline_count))&&Number(r.baseline_count)>0&&Number(r.baseline_count)<=10000&&/^[a-f0-9]{64}$/.test(r.baseline_sha256)&&typeof r.approval_source==='string'&&r.approval_source.trim().length>0;
}
