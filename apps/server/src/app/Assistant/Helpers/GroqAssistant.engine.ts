import { Logger } from '@nestjs/common';
import { AssistantAnswer, AssistantCallContext, AssistantEngine, AssistantHistoryItem, AssistantRefusal } from './Assistant.engine';
import { AssistantSeason, SeasonFetcher, allowedSeasons, clarifySeason, qaSeasonIds, stripOperation, stripSeason } from './Assistant.season';
import { requestState, requestStateMarker, resolveRequest, stripRequestState } from './Assistant.request';
import { ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import {
  CLARIFY_PRODUCT_PROVIDER, COMPOSE_SYSTEM_PROMPT, FALLBACK_PROVIDER, FALLBACK_TEXT, FETCH_FAILED_PROVIDER, FETCH_FAILED_TEXT, NEEDS_PRODUCT_PROVIDER, NO_PRODUCT_PROVIDER,
  REFUSAL_OTHER, REFUSAL_OTHER_PROVIDER, REFUSAL_SUPPLIER_PRICE, REFUSAL_SUPPLIER_PRICE_PROVIDER, RESPONSE_FORMAT,
  ComposeOutput, focusMarker, parseComposeDetailed, providerText, readFocus, stripFocus, withFocusHint, renderInventory, renderSummary, summaryFields,
} from './Assistant.compose';
import { checkParts, clarifyMany, clarifyNeeds, noProduct, productNames, resolveById, resolveProduct } from './Assistant.product';
import { CallCap, TokenLedger } from './Assistant.ledger';
import { InventoryFetcher, SCOPE_LABEL, SeasonSummaryFetcher, SummaryField, pickSummary, prepareInventory } from './Assistant.tools';
import { MONTH_NAMES_HE, MonthlySalesFetcher, MonthlySalesRow, prepareMonthlySales, renderMonthlySalesGrouped, renderMonthlySalesMonth } from './Assistant.monthly';
import { CustomerDebtFetcher, prepareCustomerDebts, renderCustomerDebts } from './Assistant.debt';
import { LowStockFetcher, LowStockRow, prepareLowStock, renderLowStock } from './Assistant.lowstock';
import { CustomerWithBalance } from '@seasonal-manager/shared-types';

const composeFormat = () => RESPONSE_FORMAT;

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
    private readonly monthly?: MonthlySalesFetcher,
    private readonly debts?: CustomerDebtFetcher,
    private readonly lowStock?: LowStockFetcher,
  ) {}

  isEnabled(ctx?: AssistantCallContext): boolean {
    const cfg = readGroqConfig(this.env());
    const ids = qaSeasonIds(this.env()['ASSISTANT_QA_SEASON_IDS']);
    if (ids !== null && (ids.length !== 2 || !this.seasons || (this.env()['AUTH_SECRET']?.length ?? 0) < 32)) return false;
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
    if (scoped) return this.replyScoped(history, ctx, catalog, cfg);
    const used = compose ? history.slice(-COMPOSE_HISTORY) : history;
    const before = used.length >= 2 ? used[used.length - 2] : undefined;
    const focusId = before && before.role === 'assistant' ? readFocus(before.content) : null;
    // Every message is stripped of the server marker and of the fixed hint token (so a user cannot forge either). Only the assistant message right
    // before the new user message gets the fixed hint, and only when a marker was decoded from it.
    const prevIndex = used.length - 2;
    const forProvider = used.map((h, i) => ({ ...h, content: stripRequestState(stripOperation(stripSeason(i === prevIndex && h.role === 'assistant' && focusId !== null ? withFocusHint(h.content) : stripFocus(h.content)))) }));
    const messages: ChatMessage[] = [{ role: 'system', content: compose ? COMPOSE_SYSTEM_PROMPT : SYSTEM_PROMPT }, ...forProvider];
    const bound = promptTokenBound(messages, compose ? 600 : 0);
    if (bound > PROMPT_TOKEN_CAP) throw new AssistantRefusal('assistant_too_long', 'ההודעה ארוכה מדי לבדיקה. קצר אותה או פתח שיחה חדשה');
    const content = await this.callOnce(cfg, messages, compose, bound + MAX_COMPLETION_TOKENS, ctx);
    if (!compose) {
      if (typeof content !== 'string' || !content.trim()) throw new Error('empty answer');
      return content;
    }
    return this.compose(content, history, ctx.userId, cfg.qaSeasonId as number, focusId);
  }

  /** Scoped QA has no model-selected execution path. Unrecognized wording abstains without a provider or business read. */
  private async replyScoped(history: AssistantHistoryItem[], ctx: AssistantCallContext, catalog: AssistantSeason[], cfg: GroqConfig): Promise<AssistantAnswer> {
    const latest = history[history.length - 1];
    if (!latest || latest.role !== 'user' || latest.content.length > 800) throw new AssistantRefusal('assistant_too_long', 'ההודעה ארוכה מדי לבדיקה. קצר אותה או פתח שיחה חדשה');
    if (cfg.qaSince === null) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    const stateAuth = { secret: this.env()['AUTH_SECRET'] ?? '', owner: ctx.userId, since: cfg.qaSince };
    const state = requestState(history, catalog, stateAuth);
    const result = resolveRequest(latest.content, catalog, ctx.currentSeasonId, state, this.now());
    if (result.kind !== 'data') return { text: result.text, providerText: requestStateMarker(result.state, stateAuth) };
    const { frame } = result;
    const row = catalog.find(c => c.id === frame.seasonId);
    const inventory = this.inventory;
    const summary = this.summary;
    if (!row || !inventory || !summary) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    const stillAllowed = () => stateAuth.secret === this.env()['AUTH_SECRET'] && JSON.stringify(readGroqConfig(this.env())) === JSON.stringify(cfg) && qaSeasonIds(this.env()['ASSISTANT_QA_SEASON_IDS'])?.sort((a, b) => a - b).join(',') === catalog.map(c => c.id).join(',') && this.isEnabled(ctx);
    if (!stillAllowed()) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    let rendered: string;
    try {
      const label = `${row.name} · נתוני דמה בלבד`;
      if (frame.operation === 'inventory') {
        const rows = await inventory(ctx.userId, frame.seasonId);
        if (!rows) throw new Error('unavailable');
        rendered = renderInventory(prepareInventory(rows), undefined, label);
      } else if (frame.operation === 'monthly_sales') {
        if (!this.monthly || frame.month?.y === -1) throw new Error('unavailable');
        const rows = await this.monthly(ctx.userId, frame.seasonId, frame.month ? { m: frame.month.m, y: frame.month.y } : null);
        if (!rows) throw new Error('unavailable');
        const view = prepareMonthlySales(rows);
        rendered = frame.month
          ? renderMonthlySalesMonth(view, `${MONTH_NAMES_HE[frame.month.m - 1]} ${frame.month.y}`, label)
          : renderMonthlySalesGrouped(view, label);
      } else if (frame.operation === 'low_stock') {
        if (!this.lowStock) throw new Error('unavailable');
        const rows = await this.lowStock(ctx.userId, frame.seasonId);
        if (!rows) throw new Error('unavailable');
        rendered = renderLowStock(prepareLowStock(rows), label);
      } else if (frame.operation === 'customer_debt') {
        if (!this.debts) throw new Error('unavailable');
        const rows = await this.debts(ctx.userId);
        if (!rows) throw new Error('unavailable');
        rendered = renderCustomerDebts(prepareCustomerDebts(rows), 'נתוני דמה בלבד');
      } else {
        const values = await summary(ctx.userId, frame.seasonId);
        if (!values) throw new Error('unavailable');
        rendered = renderSummary(pickSummary(values), summaryFields(['summary.all']), label);
      }
    } catch {
      return { text: FETCH_FAILED_TEXT, providerText: requestStateMarker({ ...state, pending: { operation: frame.operation, awaitingSeason: false } }, stateAuth) };
    }
    if (!stillAllowed()) throw new AssistantRefusal('assistant_disabled', 'העוזר עדיין לא מחובר');
    // Debt has no season of its own; its header already carries the fake-data label.
    const text = frame.operation === 'customer_debt' ? rendered : `עונה: ${row.name} (נתוני דמה בלבד)\n\n${rendered}`;
    return { text, providerText: requestStateMarker({ version: 1, success: frame, pending: null }, stateAuth) };
  }

  /** Validates the model's parts against the user's latest message, then answers every part from the server: data, fixed explanations or a clarification. */
  private async compose(content: unknown, history: AssistantHistoryItem[], userId: number, seasonId: number, focusId: number | null, scopeLabel?: string): Promise<AssistantAnswer> {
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
    let monthlyRows: MonthlySalesRow[] | null | undefined;
    const getMonthly = async () => {
      if (monthlyRows === undefined) {
        if (!this.monthly) monthlyRows = null;
        else { try { monthlyRows = await this.monthly(userId, seasonId, null); } catch { monthlyRows = null; } }
      }
      return monthlyRows;
    };
    let debtRows: CustomerWithBalance[] | null | undefined;
    const getDebts = async () => {
      if (debtRows === undefined) {
        if (!this.debts) debtRows = null;
        else { try { debtRows = await this.debts(userId); } catch { debtRows = null; } }
      }
      return debtRows;
    };
    let lowStockRows: LowStockRow[] | null | undefined;
    const getLowStock = async () => {
      if (lowStockRows === undefined) {
        if (!this.lowStock) lowStockRows = null;
        else { try { lowStockRows = await this.lowStock(userId, seasonId); } catch { lowStockRows = null; } }
      }
      return lowStockRows;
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
      if (p.refs.includes('sales.monthly')) {
        const rows = await getMonthly();
        if (!rows) { failed = true; break; }
        if (!done.has('m|all')) { done.add('m|all'); blocks.push(renderMonthlySalesGrouped(prepareMonthlySales(rows), scopeLabel ?? SCOPE_LABEL)); markers.push('[sales.monthly]'); }
      }
      if (p.refs.includes('debts.customers')) {
        const rows = await getDebts();
        if (!rows) { failed = true; break; }
        if (!done.has('d|all')) { done.add('d|all'); blocks.push(renderCustomerDebts(prepareCustomerDebts(rows), scopeLabel ?? SCOPE_LABEL)); markers.push('[debts.customers]'); }
      }
      if (p.refs.includes('inventory.low-stock')) {
        const rows = await getLowStock();
        if (!rows) { failed = true; break; }
        if (!done.has('l|all')) { done.add('l|all'); blocks.push(renderLowStock(prepareLowStock(rows), scopeLabel ?? SCOPE_LABEL)); markers.push('[inventory.low-stock]'); }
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
    return { text: [out.lead, ...blocks, out.tail].filter(Boolean).join('\n\n'), providerText: providerText(out.lead, markers, out.tail) + marker };
  }

  /** One provider call: reserve first (the call cap is checked in the same locked step), settle to the real usage. Returns the model's content. */
  private async callOnce(cfg: GroqConfig, messages: ChatMessage[], compose: boolean, reserved: number, ctx?: AssistantCallContext): Promise<unknown> {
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
      if (compose) body['response_format'] = composeFormat();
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
