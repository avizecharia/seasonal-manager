import { Logger } from '@nestjs/common';
import { AssistantAnswer, AssistantCallContext, AssistantEngine, AssistantHistoryItem, AssistantRefusal } from './Assistant.engine';
import { DECISION_SCHEMA, EMPTY_DATA_TEXT, parseDecision, readOperation, stripOperation, operationMarker, AssistantSeason, SeasonFetcher, SCOPED_COMPOSE_PROMPT, SEASON_SCHEMA, allowedSeasons, appSeasonMarker, clarifySeason, conversationSeasonHint, parseSeasonChoice, qaSeasonIds, readAppSeason, readSeason, resolveSeason, seasonMarker, seasonPrompt, stripSeason } from './Assistant.season';
import { ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import {
  CLARIFY_PRODUCT_PROVIDER, COMPOSE_SYSTEM_PROMPT, FALLBACK_PROVIDER, FALLBACK_TEXT, FETCH_FAILED_PROVIDER, FETCH_FAILED_TEXT, NEEDS_PRODUCT_PROVIDER, NO_PRODUCT_PROVIDER,
  REFUSAL_OTHER, REFUSAL_OTHER_PROVIDER, REFUSAL_SUPPLIER_PRICE, REFUSAL_SUPPLIER_PRICE_PROVIDER, RESPONSE_FORMAT,
  ComposeOutput, ComposePart, focusMarker, parseComposeDetailed, providerText, readFocus, stripFocus, withFocusHint, renderInventory, renderSummary, summaryFields,
} from './Assistant.compose';
import { checkParts, clarifyMany, clarifyNeeds, noProduct, productNames, resolveById, resolveProduct } from './Assistant.product';
import { CallCap, TokenLedger } from './Assistant.ledger';
import { InventoryFetcher, SeasonSummaryFetcher, SummaryField, cleanLabel, pickSummary, prepareInventory } from './Assistant.tools';

const composeFormat = (scoped: boolean) => scoped ? { type: 'json_schema', json_schema: { ...RESPONSE_FORMAT.json_schema, schema: { ...RESPONSE_FORMAT.json_schema.schema, properties: { ...RESPONSE_FORMAT.json_schema.schema.properties, season: SEASON_SCHEMA, decision: DECISION_SCHEMA }, required: [...RESPONSE_FORMAT.json_schema.schema.required, 'season', 'decision'] } } } : RESPONSE_FORMAT;

export const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_MODEL = 'openai/gpt-oss-120b';
/** Output limit for one answer. For this model it also covers the hidden reasoning tokens. */
export const MAX_COMPLETION_TOKENS = 700;
/** The most prompt tokens one call may carry (system prompt, framing and history together). */
export const PROMPT_TOKEN_CAP = 4_800;
/** A fake-test conversation holds at most this many turns (a turn is a user message and the answer). */
export const QA_MAX_TURNS = 10;
const REQUEST_TIMEOUT_MS = 9_000;
const DEFAULT_BLOCK_MS = 60_000;
const MAX_BLOCK_MS = 10 * 60_000;

export const SYSTEM_PROMPT = 'אתה עוזר ניסיוני באפליקציית ניהול עסק עונתי. בשלב הזה אין לך גישה לשום נתונים של העסק ואין לך יכולת לבצע פעולות או לשנות דבר. ענה בעברית, קצר וענייני. אם מבקשים ממך נתונים או פעולה, הסבר שעדיין אי אפשר.';

/** The most provider calls a test window may make, counted in the ledger (failed, blocked and crashed attempts included). */
export const QA_CALL_CAP = 6;
/** A QA activation must expire within twenty minutes, even if deployment-based shutdown stalls. */
export const QA_MAX_WINDOW_MS = 20 * 60_000;
/** How many earlier messages the model sees. */
export const COMPOSE_HISTORY = 6;

export interface GroqConfig {
  enabled: boolean;
  apiKey: string;
  qaUserId: number | null;
  qaSince: number | null;
  qaUntil: number | null;
  qaSeasonId: number | null;
  maxCalls: number;
  model: string;
}

/** Reads the switches at call time. Anything missing or malformed means off. */
export function readGroqConfig(env: NodeJS.ProcessEnv = process.env): GroqConfig {
  const num = (v: string | undefined) => {
    if (!v || !/^\d+$/.test(v)) return null;
    const n = Number(v);
    return Number.isSafeInteger(n) && n >= 0 ? n : null;
  };
  return {
    enabled: env['ASSISTANT_ENGINE_ENABLED'] === '1',
    apiKey: env['GROQ_API_KEY'] ?? '',
    qaUserId: num(env['ASSISTANT_QA_USER_ID']),
    qaSince: num(env['ASSISTANT_QA_SINCE']),
    qaUntil: num(env['ASSISTANT_QA_UNTIL']),
    qaSeasonId: num(env['ASSISTANT_QA_SEASON_ID']),
    maxCalls: Math.min(num(env['ASSISTANT_QA_MAX_CALLS']) ?? QA_CALL_CAP, QA_CALL_CAP),
    model: env['ASSISTANT_MODEL'] || DEFAULT_MODEL,
  };
}

/**
 * A safe upper bound on the prompt's tokens. A token covers at least one byte of text, so the UTF-8 byte count can never be smaller
 * than the real token count; the per-message and priming allowances cover the role framing the provider adds.
 */
export function promptTokenBound(messages: { content: string | null }[], extraBytes = 0): number {
  return messages.reduce((sum, m) => sum + Buffer.byteLength(m.content ?? '', 'utf8') + 8, 16) + extraBytes;
}

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/**
 * Compose mode (a QA season and both fetchers set): one strict-schema call that only names what to show; the server fetches and renders every value.
 * Otherwise plain chat with no application data. It answers for exactly one switched-on test user and only in conversations
 * created after the switch-on time, and it reserves tokens in the ledger before every call.
 */
export class GroqAssistantEngine implements AssistantEngine {
  private readonly log = new Logger('GroqAssistant');

  constructor(
    private readonly ledger: TokenLedger,
    private readonly env: () => NodeJS.ProcessEnv = () => process.env,
    private readonly doFetch: FetchLike = fetch as unknown as FetchLike,
    private readonly now: () => number = Date.now,
    private readonly summary?: SeasonSummaryFetcher,
    private readonly inventory?: InventoryFetcher,
    private readonly seasons?: SeasonFetcher,
  ) {}

  isEnabled(ctx?: AssistantCallContext): boolean {
    const cfg = readGroqConfig(this.env());
    const ids = qaSeasonIds(this.env()['ASSISTANT_QA_SEASON_IDS']);
    if (ids !== null && (ids.length !== 2 || !this.seasons)) return false;
    if (!cfg.enabled || !cfg.apiKey || cfg.qaUserId === null || cfg.qaSince === null) return false;
    const now = this.now();
    if (!Number.isSafeInteger(now) || cfg.qaSince <= 0 || cfg.qaUntil === null || cfg.qaUntil <= cfg.qaSince || cfg.qaUntil - cfg.qaSince > QA_MAX_WINDOW_MS || now < cfg.qaSince || now >= cfg.qaUntil) return false;
    if (!ctx || ctx.userId !== cfg.qaUserId) return false;
    if (ctx.conversationCreatedAt !== undefined && ctx.conversationCreatedAt < cfg.qaSince) return false;
    return true;
  }

  async reply(history: AssistantHistoryItem[], ctx?: AssistantCallContext): Promise<string | AssistantAnswer> {
    const cfg = readGroqConfig(this.env());
    if (!this.isEnabled(ctx) || ctx?.conversationCreatedAt === undefined) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    if (history.length > QA_MAX_TURNS * 2 + 1) throw new AssistantRefusal('assistant_test_limit', 'שיחת הבדיקה הגיעה לאורך המרבי. פתח שיחה חדשה');

    const ids = qaSeasonIds(this.env()['ASSISTANT_QA_SEASON_IDS']);
    const scoped = ids !== null;
    let catalog: AssistantSeason[] = [];
    if (scoped) {
      try { catalog = allowedSeasons(await this.seasons!(ctx.userId, ids), ids); } catch { /* fail closed */ }
      if (catalog.length !== 2) return { text: clarifySeason([]).text, providerText: '[נדרשת הבהרת עונה]' };
    }
    const compose = (scoped || cfg.qaSeasonId !== null) && !!this.summary && !!this.inventory;
    if (scoped && !compose) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    const used = compose ? history.slice(-COMPOSE_HISTORY) : history;
    // The server's own focus marker is read only from the assistant message right before the new user message, and is removed from everything the provider gets.
    const before = used.length >= 2 ? used[used.length - 2] : undefined;
    let focusId = before && before.role === 'assistant' ? readFocus(before.content) : null;
    const priorSeasonId = before && before.role === 'assistant' ? readSeason(before.content) : null;
    const priorOperation = before && before.role === 'assistant' ? readOperation(before.content) : null;
    const priorAppId = before && before.role === 'assistant' ? readAppSeason(before.content) : undefined;
    // Every message is stripped of the server marker and of the fixed hint token (so a user cannot forge either). Only the assistant message right
    // before the new user message gets the fixed hint, and only when a marker was decoded from it.
    const prevIndex = used.length - 2;
    const forProvider = used.map((h, i) => ({ ...h, content: stripOperation(stripSeason(i === prevIndex && h.role === 'assistant' && focusId !== null ? withFocusHint(h.content) : stripFocus(h.content))) }));
    const messages: ChatMessage[] = [{ role: 'system', content: compose ? (scoped ? SCOPED_COMPOSE_PROMPT + seasonPrompt(catalog) + conversationSeasonHint(catalog, ctx.currentSeasonId, priorSeasonId, priorAppId) + (priorOperation && conversationSeasonHint(catalog, ctx.currentSeasonId, priorSeasonId, priorAppId) ? ` Last validated operation refs: ${priorOperation.join(',')}.` : '') : COMPOSE_SYSTEM_PROMPT) : SYSTEM_PROMPT }, ...forProvider];
    const bound = promptTokenBound(messages, compose ? (scoped ? Buffer.byteLength(JSON.stringify(composeFormat(true)), 'utf8') : 600) : 0);
    if (bound > PROMPT_TOKEN_CAP) throw new AssistantRefusal('assistant_too_long', 'ההודעה ארוכה מדי לבדיקה. קצר אותה או פתח שיחה חדשה');

    let content = await this.callOnce(cfg, messages, compose, bound + MAX_COMPLETION_TOKENS, scoped, ctx);
    let resolved: AssistantSeason | undefined;
    if (scoped) {
      let object: Record<string, unknown> | null = null;
      try { const candidate = typeof content === 'string' ? JSON.parse(content) : content; if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) object = candidate as Record<string, unknown>; } catch { /* fail closed */ }
      const decision = parseDecision(object?.['decision']);
      const latest = [...history].reverse().find((h) => h.role === 'user')?.content ?? '';
      const rest = object ? Object.fromEntries(Object.entries(object).filter(([key]) => key !== 'season' && key !== 'decision')) : {};
      const rejectDecision = (reason: string): AssistantAnswer => {
        this.log.warn(`decision rejected reason=${reason}`);
        return { text: EMPTY_DATA_TEXT, providerText: FALLBACK_PROVIDER };
      };
      if (!decision) return rejectDecision('invalid_decision');
      this.log.log(`decision kind=${decision.kind} reason=${decision.reason}`);
      if (decision.kind === 'repeat') {
        if (!/^(?:ו?מה|ו?איך|ו?תציג|ו?תראה)?\s*(?:ב|ל|מ)?(?:ה)?עונה\s+(?:ה)?(?:קודמת|אחרת|נוכחית|פתוחה)\s*[?!.,]*$/u.test(latest.trim()) || !Array.isArray(rest['parts']) || rest['parts'].length || !priorOperation || !conversationSeasonHint(catalog, ctx.currentSeasonId, priorSeasonId, priorAppId)) return rejectDecision('repeat_without_valid_operation');
        rest['parts'] = [{ kind: 'show_data', refs: priorOperation, product_query: '', product_source: 'none' }];
      }

      const checked = parseComposeDetailed(JSON.stringify({ ...rest, lead: (decision.kind === 'chat' || decision.kind === 'clarify') && rest['lead'] === '' && rest['tail'] === '' ? 'הבהרה' : rest['lead'] }));
      if ('reason' in checked) return rejectDecision(`compose_${checked.reason}`);
      const kinds = checked.out.parts.map((p) => p.kind);
      const data = kinds.some((k) => k === 'show_data');
      const needs = kinds.includes('needs_product');
      const unsupported = kinds.some((k) => k === 'unsupported_other' || k === 'unsupported_supplier_price');
      if (decision.kind === 'chat') {
        if (kinds.length) return rejectDecision('chat_with_parts');
        // No unverified prose may pretend a data answer succeeded. Greetings have fixed wording too.
        const greeting = /^(?:תודה|תודה רבה|שלום|היי|אהלן)[!. ]*$/u.test(latest.trim());
        const old = catalog.find((s) => s.id === priorSeasonId);
        return { text: greeting ? 'בשמחה. אפשר לבקש סיכום עונה או מלאי.' : EMPTY_DATA_TEXT,
          providerText: '[שיחה ללא נתונים]' + (old ? ` ${seasonMarker(old.id)} ${appSeasonMarker(priorAppId ?? undefined)}${priorOperation ? ` [operation:${priorOperation.join(',')}]` : ''}` : '') };
      }
      if (decision.kind === 'clarify' && decision.reason === 'season') {
        if (kinds.length || parseSeasonChoice(object?.['season'])?.source !== 'clarify') return rejectDecision('inconsistent_season_clarification');
        this.log.log('season rejected reason=model_clarification');
        return { text: clarifySeason(catalog).text, providerText: '[נדרשת הבהרת עונה]' };
      }
      if (decision.kind === 'clarify' ? !needs || data || unsupported : decision.kind === 'unsupported' ? !unsupported || data || needs : !data || needs) return rejectDecision('inconsistent_parts');
      if (decision.kind === 'unsupported') {
        return await this.compose(JSON.stringify(rest), history, ctx.userId, 0, null);
      }
      const choice = parseSeasonChoice(object?.['season']);
      const resolution = choice ? resolveSeason(choice, latest, catalog, ctx.currentSeasonId, priorSeasonId, priorAppId) : clarifySeason(catalog);
      if ('text' in resolution) {
        this.log.warn(`season rejected reason=${choice ? 'unresolved_choice' : 'invalid_choice'} source=${choice?.source ?? 'invalid'}`);
        return { text: resolution.text, providerText: '[נדרשת הבהרת עונה]' };
      }
      this.log.log(`season resolved source=${choice?.source}`);
      resolved = resolution.season;
      // A legacy product marker has no season proof. Never reuse it in scoped mode.
      if (priorSeasonId !== resolved.id) focusId = null;
      content = JSON.stringify(rest);
    }
    if (!compose) {
      if (typeof content !== 'string' || !content.trim()) throw new Error('empty answer');
      return content;
    }
    const answer = await this.compose(content, history, ctx.userId, resolved?.id ?? cfg.qaSeasonId as number, focusId, resolved ? `${resolved.name} · נתוני דמה בלבד` : undefined, !!resolved);
    return resolved ? { text: `עונה: ${resolved.name} (נתוני דמה בלבד)\n\n${answer.text}`, providerText: `${answer.providerText} ${seasonMarker(resolved.id)} ${appSeasonMarker(ctx.currentSeasonId)}` } : answer;
  }

  /** Validates the model's parts against the user's latest message, then answers every part from the server: data, fixed explanations or a clarification. */
  private async compose(content: unknown, history: AssistantHistoryItem[], userId: number, seasonId: number, focusId: number | null, scopeLabel?: string, scopedOperation = false): Promise<AssistantAnswer> {
    const reject = async (reason: string): Promise<AssistantAnswer> => {
      // The reason is a code only: neither the model's text nor any value is logged.
      this.log.warn(`compose output rejected reason=${reason} focus_decoded=${focusId !== null ? 'yes' : 'no'}`);
      // A product word the user never wrote: show nothing, ask which product (never guess one). Falls back to the generic text if the list is unavailable.
      if (reason === 'product_word_not_in_latest_message' && this.inventory) {
        try {
          const rows = await this.inventory(userId, seasonId);
          if (rows) return { text: clarifyNeeds(productNames(rows)), providerText: NEEDS_PRODUCT_PROVIDER };
        } catch { /* generic text below */ }
      }
      return { text: FALLBACK_TEXT, providerText: FALLBACK_PROVIDER };
    };
    const parsed = parseComposeDetailed(content);
    if ('reason' in parsed) return await reject(parsed.reason);
    const out = (parsed as { out: ComposeOutput }).out;
    const dropped = (parsed as { dropped: string[] }).dropped;
    if (dropped.length > 0) this.log.warn(`compose prose dropped reason=${dropped.join(',')}`);
    const latest = [...history].reverse().find((h) => h.role === 'user')?.content ?? '';
    const placed = checkParts(out.parts, latest);
    if ('reason' in placed) return await reject(placed.reason);
    const parts = placed.parts;

    const blocks: string[] = [];
    const markers: string[] = [];
    // Distinct products shown by this answer. The next question can say "it" only when exactly one was shown and nothing else listed products.
    const shown = new Set<number | null>();
    let resolved = 'na';
    const done = new Set<string>();
    let summaryValues: Record<SummaryField, number> | null | undefined;
    let inventoryRows: ProductAvailabilityRow[] | null | undefined;
    const getSummary = async () => {
      if (summaryValues === undefined) {
        try { const s = await this.summary!(userId, seasonId); summaryValues = s ? pickSummary(s) : null; } catch { summaryValues = null; }
      }
      return summaryValues;
    };
    const getInventory = async () => {
      if (inventoryRows === undefined) {
        try { inventoryRows = await this.inventory!(userId, seasonId); } catch { inventoryRows = null; }
      }
      return inventoryRows;
    };
    let failed = false;
    for (const p of parts) {
      if (p.kind === 'unsupported_supplier_price') { blocks.push(REFUSAL_SUPPLIER_PRICE); markers.push(REFUSAL_SUPPLIER_PRICE_PROVIDER); continue; }
      if (p.kind === 'unsupported_other') { blocks.push(REFUSAL_OTHER); markers.push(REFUSAL_OTHER_PROVIDER); continue; }
      if (p.kind === 'needs_product') {
        const rows = await getInventory();
        if (!rows) { failed = true; break; }
        blocks.push(clarifyNeeds(productNames(rows)));
        markers.push(NEEDS_PRODUCT_PROVIDER);
        continue;
      }
      const fields = summaryFields(p.refs);
      if (fields.length > 0) {
        const values = await getSummary();
        if (!values) { failed = true; break; }
        const dk = `s|${[...fields].sort().join(',')}`;
        if (!done.has(dk)) { done.add(dk); blocks.push(renderSummary(values, fields, scopeLabel)); markers.push(...p.refs.filter((r) => r !== 'inventory.table').map((r) => `[${r}]`)); }
      }
      if (p.refs.includes('inventory.table')) {
        const rows = await getInventory();
        if (!rows) { failed = true; break; }
        markers.push('[inventory.table]');
        // The product comes from this part's own words, or from the product the server showed last. Never from the model's memory of older messages.
        const res = p.source === 'last_shown' ? resolveById(rows, focusId) : p.source === 'message' ? resolveProduct(rows, p.productQuery) : null;
        if (p.source === 'last_shown') resolved = res && res.kind === 'one' ? 'yes' : 'no';
        if (res && res.kind === 'one') {
          const id = res.rows[0].productId ?? null;
          const ik = `i|${id ?? res.name}`;
          if (!done.has(ik)) { done.add(ik); shown.add(id); blocks.push(renderInventory(prepareInventory(res.rows), res.name, scopeLabel)); }
        } else if (res && res.kind === 'many') { blocks.push(clarifyMany(res.names)); markers.push(CLARIFY_PRODUCT_PROVIDER); shown.add(null); }
        else if (p.source === 'last_shown') { blocks.push(clarifyNeeds(productNames(rows))); markers.push(NEEDS_PRODUCT_PROVIDER); shown.add(null); }
        else if (res) { blocks.push(noProduct(p.productQuery)); markers.push(NO_PRODUCT_PROVIDER); shown.add(null); }
        else if (!done.has('i|all')) { done.add('i|all'); blocks.push(renderInventory(prepareInventory(rows), undefined, scopeLabel)); shown.add(null); }
      }
    }
    // Focus is kept only after an answer that showed exactly one product and nothing else, so "it" can never point at a summary figure.
    const only = shown.size === 1 ? [...shown][0] : null;
    const productOnly = blocks.length === 1 && markers.every((m) => m === '[inventory.table]');
    const marker = typeof only === 'number' && productOnly ? ` ${focusMarker(only)}` : '';
    this.log.log(`compose ok parts=${parts.map((p) => p.kind).join(',') || 'chat'} sources=${[...new Set(parts.map((p) => p.source))].join(',') || 'na'} focus_written=${marker ? 'yes' : 'no'} focus_decoded=${focusId !== null ? 'yes' : 'no'} focus_resolved=${resolved} ${failed ? 'fetch_failed' : 'rendered'}`);
    // If a fetch fails the model's own wording is dropped too, so no sentence is left promising data that is not there.
    if (failed) return { text: FETCH_FAILED_TEXT, providerText: FETCH_FAILED_PROVIDER };
    return { text: [out.lead, ...blocks, out.tail].filter(Boolean).join('\n\n'), providerText: providerText(out.lead, markers, out.tail) + marker + (scopedOperation && operationMarker(parts) && blocks.length && parts.every((p) => p.kind === 'show_data') && markers.every((m) => /^\[(?:summary\.[a-zA-Z]+|inventory.table)\]$/.test(m)) ? ` ${operationMarker(parts)}` : '') };
  }

  /** One provider call: reserve first (the call cap is checked in the same locked step), settle to the real usage. Returns the model's content. */
  private async callOnce(cfg: GroqConfig, messages: ChatMessage[], compose: boolean, reserved: number, scoped = false, ctx?: AssistantCallContext): Promise<unknown> {
    const cap: CallCap | undefined = cfg.qaSince === null ? undefined : { sinceMs: cfg.qaSince, maxCalls: cfg.maxCalls };
    const reservation = await this.ledger.reserve(reserved, this.now(), cap);
    if ('reason' in reservation) {
      if (reservation.reason === 'calls') throw new AssistantRefusal('assistant_call_cap', 'הגענו למגבלת הקריאות של הבדיקה');
      if (reservation.reason === 'day') throw new AssistantRefusal('assistant_daily_cap', 'הגענו למכסה היומית של הבדיקה. אפשר לנסות שוב מחר');
      throw new AssistantRefusal('assistant_busy_quota', 'העוזר עסוק כרגע. נסה שוב בעוד דקה');
    }
    const res = { id: reservation.id };
    try {
      const body: Record<string, unknown> = { model: cfg.model, messages, max_completion_tokens: MAX_COMPLETION_TOKENS, reasoning_effort: 'low', temperature: 0.3, stream: false };
      if (compose) body['response_format'] = composeFormat(scoped);
      const init = {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      };
      // reserve may wait on the ledger lock. Revalidate at the last synchronous boundary before sending.
      // Keep the reservation counted if expiry or a configuration change closes the gate while waiting.
      const fresh = readGroqConfig(this.env());
      if (JSON.stringify(fresh) !== JSON.stringify(cfg) || !this.isEnabled(ctx)) {
        await this.ledger.fail(res.id);
        throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
      }
      const resp = await this.doFetch(GROQ_URL, init);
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
      return data.choices?.[0]?.message?.content;
    } catch (e) {
      if (e instanceof AssistantRefusal) throw e;
      // Timeout, network error or a malformed answer: the call may still have been counted, so keep the reservation in full.
      await this.ledger.fail(res.id).catch(() => undefined);
      this.log.warn(`call failed ${e instanceof Error ? e.name : 'error'}`);
      throw e;
    }
  }
}
