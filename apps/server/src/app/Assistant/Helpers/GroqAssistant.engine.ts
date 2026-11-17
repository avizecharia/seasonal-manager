import { Logger } from '@nestjs/common';
import { AssistantCallContext, AssistantEngine, AssistantHistoryItem, AssistantRefusal } from './Assistant.engine';
import { TokenLedger } from './Assistant.ledger';

export const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_MODEL = 'openai/gpt-oss-120b';
/** Output limit for one answer. For this model it also covers the hidden reasoning tokens. */
export const MAX_COMPLETION_TOKENS = 700;
/** The most prompt tokens one call may carry (system prompt, framing and history together). */
export const PROMPT_TOKEN_CAP = 3_500;
/** A fake-test conversation holds at most this many turns (a turn is a user message and the answer). */
export const QA_MAX_TURNS = 10;
const REQUEST_TIMEOUT_MS = 9_000;
const DEFAULT_BLOCK_MS = 60_000;
const MAX_BLOCK_MS = 10 * 60_000;

export const SYSTEM_PROMPT = 'אתה עוזר ניסיוני באפליקציית ניהול עסק עונתי. בשלב הזה אין לך גישה לשום נתונים של העסק ואין לך יכולת לבצע פעולות או לשנות דבר. ענה בעברית, קצר וענייני. אם מבקשים ממך נתונים או פעולה, הסבר שעדיין אי אפשר.';

export interface GroqConfig {
  enabled: boolean;
  apiKey: string;
  qaUserId: number | null;
  qaSince: number | null;
  model: string;
}

/** Reads the switches at call time. Anything missing or malformed means off. */
export function readGroqConfig(env: NodeJS.ProcessEnv = process.env): GroqConfig {
  const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null);
  return {
    enabled: env['ASSISTANT_ENGINE_ENABLED'] === '1',
    apiKey: env['GROQ_API_KEY'] ?? '',
    qaUserId: num(env['ASSISTANT_QA_USER_ID']),
    qaSince: num(env['ASSISTANT_QA_SINCE']),
    model: env['ASSISTANT_MODEL'] || DEFAULT_MODEL,
  };
}

/**
 * A safe upper bound on the prompt's tokens. A token covers at least one byte of text, so the UTF-8 byte count can never be smaller
 * than the real token count; the per-message and priming allowances cover the role framing the provider adds.
 */
export function promptTokenBound(messages: { content: string }[]): number {
  return messages.reduce((sum, m) => sum + Buffer.byteLength(m.content, 'utf8') + 8, 16);
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/**
 * Chat only: no tools and no application data. It answers for exactly one switched-on test user and only in conversations
 * created after the switch-on time, and it reserves tokens in the ledger before every call.
 */
export class GroqAssistantEngine implements AssistantEngine {
  private readonly log = new Logger('GroqAssistant');

  constructor(
    private readonly ledger: TokenLedger,
    private readonly env: () => NodeJS.ProcessEnv = () => process.env,
    private readonly doFetch: FetchLike = fetch as unknown as FetchLike,
    private readonly now: () => number = Date.now,
  ) {}

  isEnabled(ctx?: AssistantCallContext): boolean {
    const cfg = readGroqConfig(this.env());
    if (!cfg.enabled || !cfg.apiKey || cfg.qaUserId === null || cfg.qaSince === null) return false;
    if (!ctx || ctx.userId !== cfg.qaUserId) return false;
    if (ctx.conversationCreatedAt !== undefined && ctx.conversationCreatedAt < cfg.qaSince) return false;
    return true;
  }

  async reply(history: AssistantHistoryItem[], ctx?: AssistantCallContext): Promise<string> {
    const cfg = readGroqConfig(this.env());
    if (!this.isEnabled(ctx) || ctx?.conversationCreatedAt === undefined) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    if (history.length > QA_MAX_TURNS * 2 + 1) throw new AssistantRefusal('assistant_test_limit', 'שיחת הבדיקה הגיעה לאורך המרבי. פתח שיחה חדשה');

    const messages = [{ role: 'system' as const, content: SYSTEM_PROMPT }, ...history];
    if (promptTokenBound(messages) > PROMPT_TOKEN_CAP) throw new AssistantRefusal('assistant_too_long', 'ההודעה ארוכה מדי לבדיקה. קצר אותה או פתח שיחה חדשה');

    const reserved = promptTokenBound(messages) + MAX_COMPLETION_TOKENS;
    const reservation = await this.ledger.reserve(reserved, this.now());
    if ('reason' in reservation) {
      if (reservation.reason === 'day') throw new AssistantRefusal('assistant_daily_cap', 'הגענו למכסה היומית של הבדיקה. אפשר לנסות שוב מחר');
      throw new AssistantRefusal('assistant_busy_quota', 'העוזר עסוק כרגע. נסה שוב בעוד דקה');
    }
    const res = { id: reservation.id };
    try {
      const resp = await this.doFetch(GROQ_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: cfg.model, messages, max_completion_tokens: MAX_COMPLETION_TOKENS, reasoning_effort: 'low', temperature: 0.3, stream: false }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (resp.status === 429) {
        const wait = Number(resp.headers.get('retry-after'));
        const ms = Number.isFinite(wait) && wait > 0 ? Math.min(wait * 1000, MAX_BLOCK_MS) : DEFAULT_BLOCK_MS;
        await this.ledger.block(res.id, this.now() + ms);
        this.log.warn('provider status 429');
        throw new AssistantRefusal('assistant_busy_quota', 'העוזר עסוק כרגע. נסה שוב בעוד דקה');
      }
      if (!resp.ok) {
        await this.ledger.fail(res.id);
        this.log.warn(`provider status ${resp.status}`);
        throw new Error('provider error');
      }
      const data = (await resp.json()) as { choices?: { message?: { content?: unknown } }[]; usage?: { total_tokens?: unknown } };
      const total = Number(data.usage?.total_tokens);
      if (Number.isFinite(total) && total >= 0) await this.ledger.settle(res.id, total);
      else await this.ledger.fail(res.id);
      this.log.log(`call ok tokens=${Number.isFinite(total) ? total : 'unknown'} reserved=${reserved}`);
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || !text.trim()) throw new Error('empty answer');
      return text;
    } catch (e) {
      if (e instanceof AssistantRefusal) throw e;
      // Timeout, network error or a malformed answer: the call may still have been counted, so keep the reservation in full.
      await this.ledger.fail(res.id).catch(() => undefined);
      this.log.warn(`call failed ${e instanceof Error ? e.name : 'error'}`);
      throw e;
    }
  }
}
