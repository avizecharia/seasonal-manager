import {SingleDiagnosticReservation,SINGLE_DIAGNOSTIC_ID,SINGLE_DIAGNOSTIC_TOKENS,SINGLE_DIAGNOSTIC_SHARED_CEILING,singleDiagnosticRowAllows} from './Assistant.single-diagnostic';
import {FINAL18_RETIRED_CAMPAIGNS,FINAL18_CAMPAIGN,FINAL18_CEILING,FINAL18_RESERVED,FINAL18_ROSTER,FINAL18_MAX_CALLS,Final18Reservation,LEDGER_HISTORY_COLUMNS,ledgerHistorySha256,final18RowAllows} from './Assistant.final18-v10-qa';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;
/** Groq's free limits are 8K tokens per minute and 200K per day. These are the ceilings we allow ourselves. */
export const TOKENS_PER_MINUTE_CAP = 6_000;
export const TOKENS_PER_DAY_CAP = 100_000;
const LOCK_KEY = 7311001;

export interface CallCap { sinceMs: number; maxCalls: number; campaignId?: string; qa?:Final18Reservation;diagnostic?:SingleDiagnosticReservation }

export type Reservation = { ok: true; id: number } | { ok: false; reason: 'minute' | 'day' | 'blocked' | 'calls' | 'allowance' | 'replay'; retryAfterMs: number };

/** What the engine needs from the ledger. A fake in unit tests, Postgres in the app. */
export interface TokenLedger {
  /** With a cap, no more than maxCalls attempts (done, failed, blocked or crashed all count) may exist since sinceMs. */
  reserve(tokens: number, now: number, cap?: CallCap): Promise<Reservation>;
  settle(id: number, actualTokens: number): Promise<void>;
  /** Future current-attempt overshoot: atomic full charge plus stop, no history rewrite. */
  overshoot?(id:number,actualTokens:number,untilMs:number):Promise<void>;
  /** The call failed or its result is unknown: the reservation stays counted in full. */
  fail(id: number): Promise<void>;
  /** The provider asked us to wait (429): nothing is reserved until then. */
  block(id: number, untilMs: number): Promise<void>;
}

@Injectable()
export class PostgresTokenLedger implements TokenLedger {
  constructor(private readonly ds: DataSource) {}

  /**
   * Checks and records the reservation in one transaction under an advisory lock, so parallel requests are counted one after the other.
   * Minute window: each row counts as the larger of what was reserved and what was really used, so an overshoot is never forgotten.
   * Day window: rows that finished count their real usage, everything else counts what was reserved.
   */
  reserve(tokens: number, now: number, cap?: CallCap): Promise<Reservation> {
    return this.ds.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
      // Do not prune attempt history here. Fixed cumulative campaign caps can
      // span more than two days; deleting old rows silently resets their quota.
      const [row] = await m.query(
        `SELECT COALESCE(MAX("blockedUntilMs"), 0) AS blocked,
                COALESCE(SUM(CASE WHEN "atMs" > $2 THEN GREATEST(reserved, COALESCE(actual, 0)) ELSE 0 END), 0) AS minute,
                COALESCE(SUM(CASE WHEN state = 'done' THEN COALESCE(actual, reserved) ELSE reserved END), 0) AS day,
                COALESCE(MIN(CASE WHEN "atMs" > $2 THEN "atMs" END), 0) AS oldest_minute
           FROM assistant_token_ledger WHERE "atMs" > $1`,
        [now - DAY_MS, now - MINUTE_MS],
      );
      const blocked = Number(row.blocked);
      if (blocked > now) return { ok: false, reason: 'blocked', retryAfterMs: blocked - now } as const;
      let dayCeiling=TOKENS_PER_DAY_CAP;
      // A retired finite campaign never falls back to the ordinary allowance.
      if(!!cap?.campaignId&&FINAL18_RETIRED_CAMPAIGNS.includes(cap.campaignId))return {ok:false,reason:'allowance',retryAfterMs:DAY_MS} as const;
      if(cap?.diagnostic||cap?.campaignId===SINGLE_DIAGNOSTIC_ID){
        const d=cap?.diagnostic,deny={ok:false,reason:'allowance',retryAfterMs:DAY_MS} as const;
        if(!d||cap?.qa||cap.campaignId!==SINGLE_DIAGNOSTIC_ID||cap.maxCalls!==1||tokens!==SINGLE_DIAGNOSTIC_TOKENS||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(d.allowanceId))return deny;
        const [grant]=await m.query('SELECT * FROM assistant_action_diagnostic_allowance WHERE id=$1 FOR UPDATE',[d.allowanceId]);
        if(!singleDiagnosticRowAllows(grant,d,now)||cap.sinceMs!==Number(grant.since_ms)||Number(grant.cleanup_due_ms)-now<15000||Number(grant.until_ms)-now<15000)return deny;
        if((await m.query('SELECT id FROM assistant_final18_qa_allowance WHERE enabled LIMIT 1')).length||(await m.query("SELECT id FROM assistant_token_ledger WHERE state='reserved' LIMIT 1")).length)return deny;
        const [conversation]=await m.query('SELECT id FROM assistant_conversation WHERE id=$1 AND "userId"=11 AND kind=$2',[d.conversationId,'assistant']);if(!conversation)return deny;
        const history=await m.query('SELECT '+LEDGER_HISTORY_COLUMNS+' FROM assistant_token_ledger WHERE id<=$1 ORDER BY id',[grant.baseline_last_id]);
        if(history.length!==Number(grant.baseline_count)||ledgerHistorySha256(history)!==grant.baseline_sha256)return deny;
        const [used]=await m.query('SELECT COUNT(*)::int AS calls FROM assistant_token_ledger WHERE campaign_id=$1',[SINGLE_DIAGNOSTIC_ID]);if(Number(used.calls)!==0)return {ok:false,reason:'replay',retryAfterMs:DAY_MS} as const;
        dayCeiling=SINGLE_DIAGNOSTIC_SHARED_CEILING;
      }else if(cap?.qa||cap?.campaignId===FINAL18_CAMPAIGN){
        const q=cap?.qa,deny={ok:false,reason:'allowance',retryAfterMs:DAY_MS} as const;
        if(!q||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(q.allowanceId)||cap?.campaignId!==FINAL18_CAMPAIGN||cap.maxCalls!==FINAL18_MAX_CALLS||!Number.isSafeInteger(tokens)||tokens<1)return deny;
        const [grant]=await m.query('SELECT * FROM assistant_final18_qa_allowance WHERE id=$1 FOR UPDATE',[q.allowanceId]);
        if(!final18RowAllows(grant,q,now)||cap.sinceMs!==Number(grant.since_ms))return deny;
        const entry=FINAL18_ROSTER.find(e=>e.payloadSha256===q.payloadSha256);if(!entry||entry.tokens!==tokens)return deny;
        const [conversation]=await m.query('SELECT id FROM assistant_conversation WHERE id=$1 AND "userId"=11 AND kind=$2',[q.conversationId,'assistant']);if(!conversation)return deny;
        const history=await m.query('SELECT '+LEDGER_HISTORY_COLUMNS+' FROM assistant_token_ledger WHERE id<=$1 ORDER BY id',[grant.baseline_last_id]);
        if(history.some((r:{state:string})=>r.state==='reserved')||history.length!==Number(grant.baseline_count)||ledgerHistorySha256(history)!==grant.baseline_sha256)return deny;
        const [used]=await m.query('SELECT COUNT(*)::int AS calls,COALESCE(SUM(reserved),0)::int AS reserved,COUNT(*) FILTER(WHERE qa_payload_sha256=$2)::int AS replay FROM assistant_token_ledger WHERE campaign_id=$1',[FINAL18_CAMPAIGN,q.payloadSha256]);
        if(Number(used.replay)>0)return {ok:false,reason:'replay',retryAfterMs:DAY_MS} as const;
        if(Number(used.calls)>=FINAL18_MAX_CALLS||Number(used.reserved)+tokens>FINAL18_RESERVED)return deny;
        dayCeiling=FINAL18_CEILING;
      }

      if (cap) {
        // Counted under the same lock as the insert below, so parallel requests cannot both pass the cap. Every row is one attempt, whatever its state.
        if(cap.campaignId && !/^[a-z0-9_]{1,100}$/.test(cap.campaignId))throw new Error('invalid_campaign');
        const [{ calls }] = cap.campaignId ? await m.query('SELECT COUNT(*)::int AS calls FROM assistant_token_ledger WHERE campaign_id=$1',[cap.campaignId]) : await m.query('SELECT COUNT(*)::int AS calls FROM assistant_token_ledger WHERE "atMs" >= $1', [cap.sinceMs]);
        if (Number(calls) >= cap.maxCalls) return { ok: false, reason: 'calls', retryAfterMs: DAY_MS } as const;
      }
      if (Number(row.day) + tokens > dayCeiling) return { ok: false, reason: 'day', retryAfterMs: DAY_MS } as const;
      if (Number(row.minute) + tokens > TOKENS_PER_MINUTE_CAP) {
        const oldest = Number(row.oldest_minute);
        return { ok: false, reason: 'minute', retryAfterMs: Math.max(1000, oldest + MINUTE_MS - now) } as const;
      }
      const [{ id }] = await m.query(`INSERT INTO assistant_token_ledger ("atMs", reserved, state,campaign_id,qa_allowance_id,qa_payload_sha256) VALUES ($1, $2, 'reserved',$3,$4,$5) RETURNING id`, [now, tokens,cap?.campaignId??null,cap?.qa?.allowanceId??null,cap?.diagnostic?.payloadSha256??cap?.qa?.payloadSha256??null]);
      return { ok: true, id: Number(id) } as const;
    });
  }

  async settle(id: number, actualTokens: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET actual = $2, state = 'done' WHERE id = $1`, [id, Math.max(0, Math.round(actualTokens))]);
  }

  async overshoot(id:number,actualTokens:number,untilMs:number){
    await this.ds.query(`UPDATE assistant_token_ledger SET actual=GREATEST(reserved,$2),state='done',"blockedUntilMs"=GREATEST(COALESCE("blockedUntilMs",0),$3) WHERE id=$1`,[id,Math.max(0,Math.round(actualTokens)),untilMs]);
  }

  async fail(id: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET state = 'failed' WHERE id = $1`, [id]);
  }

  async block(id: number, untilMs: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET state = 'failed', "blockedUntilMs" = $2 WHERE id = $1`, [id, untilMs]);
  }
}
