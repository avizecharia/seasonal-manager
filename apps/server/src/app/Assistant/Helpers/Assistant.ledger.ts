import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;
/** Groq's free limits are 8K tokens per minute and 200K per day. These are the ceilings we allow ourselves. */
export const TOKENS_PER_MINUTE_CAP = 6_000;
export const TOKENS_PER_DAY_CAP = 100_000;
const LOCK_KEY = 7311001;

export interface CallCap { sinceMs: number; maxCalls: number }

export type Reservation = { ok: true; id: number } | { ok: false; reason: 'minute' | 'day' | 'blocked' | 'calls'; retryAfterMs: number };

/** What the engine needs from the ledger. A fake in unit tests, Postgres in the app. */
export interface TokenLedger {
  /** With a cap, no more than maxCalls attempts (done, failed, blocked or crashed all count) may exist since sinceMs. */
  reserve(tokens: number, now: number, cap?: CallCap): Promise<Reservation>;
  settle(id: number, actualTokens: number): Promise<void>;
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
      await m.query('DELETE FROM assistant_token_ledger WHERE "atMs" < $1', [now - 2 * DAY_MS]);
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
      if (cap) {
        // Counted under the same lock as the insert below, so parallel requests cannot both pass the cap. Every row is one attempt, whatever its state.
        const [{ calls }] = await m.query('SELECT COUNT(*)::int AS calls FROM assistant_token_ledger WHERE "atMs" >= $1', [cap.sinceMs]);
        if (Number(calls) >= cap.maxCalls) return { ok: false, reason: 'calls', retryAfterMs: DAY_MS } as const;
      }
      if (Number(row.day) + tokens > TOKENS_PER_DAY_CAP) return { ok: false, reason: 'day', retryAfterMs: DAY_MS } as const;
      if (Number(row.minute) + tokens > TOKENS_PER_MINUTE_CAP) {
        const oldest = Number(row.oldest_minute);
        return { ok: false, reason: 'minute', retryAfterMs: Math.max(1000, oldest + MINUTE_MS - now) } as const;
      }
      const [{ id }] = await m.query(`INSERT INTO assistant_token_ledger ("atMs", reserved, state) VALUES ($1, $2, 'reserved') RETURNING id`, [now, tokens]);
      return { ok: true, id: Number(id) } as const;
    });
  }

  async settle(id: number, actualTokens: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET actual = $2, state = 'done' WHERE id = $1`, [id, Math.max(0, Math.round(actualTokens))]);
  }

  async fail(id: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET state = 'failed' WHERE id = $1`, [id]);
  }

  async block(id: number, untilMs: number) {
    await this.ds.query(`UPDATE assistant_token_ledger SET state = 'failed', "blockedUntilMs" = $2 WHERE id = $1`, [id, untilMs]);
  }
}
