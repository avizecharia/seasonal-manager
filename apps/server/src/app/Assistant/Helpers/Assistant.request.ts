import { createHmac, timingSafeEqual } from 'crypto';
import { AssistantHistoryItem } from './Assistant.engine';
import { AssistantSeason } from './Assistant.season';
import { MONTH_NAMES_HE, RequestMonth, parseMonthReference, yearsForMonth } from './Assistant.monthly';

export type RequestOperation = 'inventory' | 'summary' | 'monthly_sales' | 'customer_debt' | 'low_stock';
export interface RequestFrame { operation: RequestOperation; seasonId: number; appId: number | null; scope: 'all'; month: RequestMonth | null }
export interface RequestState { version: 1; success: RequestFrame | null; pending: { operation: RequestOperation | null; awaitingSeason: boolean; month?: RequestMonth | null } | null }
export type RequestResolution = { kind: 'data'; frame: RequestFrame; state: RequestState } | { kind: 'stop' | 'chat'; text: string; state: RequestState };
const EMPTY = (): RequestState => ({ version: 1, success: null, pending: null });
const TAG = /\[request-state:([A-Za-z0-9_-]{1,1600})\.([A-Za-z0-9_-]{43})\]/g;
export interface RequestStateAuth { secret: string; owner: number; since: number }
const signState = (payload: string, auth: RequestStateAuth) => {
  if (auth.secret.length < 32 || !Number.isSafeInteger(auth.owner) || !Number.isSafeInteger(auth.since)) throw new Error('state signing unavailable');
  return createHmac('sha256', auth.secret).update(`assistant-request-v1:${auth.owner}:${auth.since}:${payload}`).digest('base64url');
};
const operation = (v: unknown): v is RequestOperation => v === 'inventory' || v === 'summary' || v === 'monthly_sales' || v === 'customer_debt' || v === 'low_stock';
const id = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
/** A stored month is exactly {m 1-12, y real-year-or-(-1 unresolved), explicitYear boolean}; the
 * unresolved sentinel is never an explicit year. */
const monthOk = (v: unknown): v is RequestMonth => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const m = v as Record<string, unknown>;
  if (Object.keys(m).sort().join() !== 'explicitYear,m,y') return false;
  if (!Number.isSafeInteger(m['m']) || (m['m'] as number) < 1 || (m['m'] as number) > 12) return false;
  if (!Number.isSafeInteger(m['y']) || (m['y'] as number) !== -1 && ((m['y'] as number) < 1900 || (m['y'] as number) > 2199)) return false;
  if (typeof m['explicitYear'] !== 'boolean') return false;
  return !(m['y'] === -1 && m['explicitYear'] === true);
};
export const normalizeRequest = (text: string) => text.normalize('NFC').replace(/[\u0591-\u05bd\u05bf\u05c1-\u05c2\u05c4-\u05c5\u05c7]/g, '').trim().replace(/[?!.,!؟]+$/u, '').trim().replace(/\s+/g, ' ');
export const stripRequestState = (text: string) => text.replace(/\[request-state:[^\]]*\]/g, '').trim();
export function requestStateMarker(state: RequestState, auth: RequestStateAuth): string {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url');
  return `[request-state:${payload}.${signState(payload, auth)}]`;
}
/** Only the immediately preceding server assistant content is eligible. Never scan a user's markers or older success. */
export function requestState(history: AssistantHistoryItem[], catalog: AssistantSeason[], auth: RequestStateAuth): RequestState {
  const before = history[history.length - 2];
  if (!before || before.role !== 'assistant') return EMPTY();
  const invalid = (): RequestState => ({ ...EMPTY(), pending: { operation: null, awaitingSeason: false } });
  const tags = [...before.content.matchAll(TAG)];
  if (tags.length !== 1 || before.content !== tags[0][0]) return invalid(); // Legacy/model prose must not silently resume.
  try {
    const expected = Buffer.from(signState(tags[0][1], auth));
    const given = Buffer.from(tags[0][2]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return invalid();
    const s = JSON.parse(Buffer.from(tags[0][1], 'base64url').toString()) as RequestState;
    if (s.version !== 1 || Object.keys(s).sort().join() !== 'pending,success,version') return invalid();
    const saved = s.success;
    if (saved !== null && (!saved || Object.keys(saved).sort().join() !== 'appId,month,operation,scope,seasonId' || !operation(saved.operation) || saved.scope !== 'all' || !id(saved.seasonId) || !catalog.some(c => c.id === saved.seasonId) || saved.appId !== null && !id(saved.appId) || saved.month !== null && !monthOk(saved.month))) return invalid();
    if (s.pending !== null) {
      if (!s.pending || typeof s.pending !== 'object') return invalid();
      const keys = Object.keys(s.pending).sort().join();
      if (keys !== 'awaitingSeason,operation' && keys !== 'awaitingSeason,month,operation') return invalid();
      if (s.pending.operation !== null && !operation(s.pending.operation)) return invalid();
      if (typeof s.pending.awaitingSeason !== 'boolean' || s.pending.awaitingSeason && s.pending.operation === null) return invalid();
      if ('month' in s.pending && s.pending.month !== null && !monthOk(s.pending.month)) return invalid();
    }
    return s;
  } catch { return invalid(); }
}
export const BOUNDED_REQUEST_TEXT = 'הניסוח הזה עדיין לא נתמך במסלול הבדיקה. אפשר לבקש "תציג מלאי של 2026", "תן סיכום של 2025", "כמה מכרתי החודש", "מי חייב לי כסף" או "מה חסר במלאי". לא נקראו נתונים.';
/** Debt is always the all-seasons balance (same as the customers screen). A season-flavored debt
 * request gets this fixed explanation, never an invented per-season number. */
export const DEBT_ALL_SEASONS_TEXT = 'חובות מוצגים תמיד לפי יתרת כל העונות של הלקוח, לא לפי עונה בודדת. אפשר לשאול "מי חייב לי כסף" בלי לציין עונה.';
const OP_LABEL: Record<RequestOperation, string> = { inventory: 'מלאי', summary: 'סיכום', monthly_sales: 'מכירות חודשיות', customer_debt: 'חובות', low_stock: 'מלאי נמוך' };
const RELATIVE_SEASON = /^בעונה (?:האחרת|הקודמת|הנוכחית|הפתוחה)$/u;
export const READ_SEASON_CONTINUATION=/^(?:ומה בעונה|ובעונה) (?:הקודמת|האחרת)$/u;
export const READ_REQUEST_FORMS: readonly (readonly [string, RequestOperation | 'monthly_single'])[] = [
      ['מה חסר במלאי', 'low_stock'], ['מלאי נמוך', 'low_stock'], ['תציג מלאי נמוך', 'low_stock'], ['מוצרים במלאי נמוך', 'low_stock'], ['מה עומד להיגמר', 'low_stock'],
      ['תציג את המלאי', 'inventory'], ['תציג מלאי', 'inventory'], ['מה המלאי', 'inventory'],
      ['תציג מכירות לפי חודש', 'monthly_sales'], ['מכירות לפי חודש', 'monthly_sales'],
      ['סיכום מכירות חודשי', 'monthly_sales'], ['תציג סיכום חודשי', 'monthly_sales'], ['תציג מכירות חודשיות', 'monthly_sales'], ['תן סיכום חודשי', 'monthly_sales'],
      ['כמה מכרתי', 'monthly_single'], ['תציג מכירות', 'monthly_single'],
      ['מי חייב לי כסף', 'customer_debt'], ['כמה חייבים לי', 'customer_debt'], ['תציג חובות לקוחות', 'customer_debt'], ['תציג חובות', 'customer_debt'], ['סיכום חובות', 'customer_debt'], ['תן חובות', 'customer_debt'], ['מה החובות', 'customer_debt'],
      ['תן את הסיכום', 'summary'], ['תן סיכום', 'summary'], ['תציג סיכום', 'summary'],
      ['התכוונתי למלאי', 'inventory'], ['התכוונתי לסיכום', 'summary'],
    ];
export function resolveRequest(latest: string, catalog: AssistantSeason[], currentId: number | undefined, state: RequestState, nowMs: number = Date.now()): RequestResolution {
  const n = normalizeRequest(latest);
  const current = currentId ?? null;
  const stop = (text: string, op: RequestOperation | null = null, awaitingSeason = false, month: RequestMonth | null = null): RequestResolution =>
    ({ kind: 'stop', text, state: { ...state, pending: { operation: op, awaitingSeason, ...(month ? { month } : {}) } } });
  const ask = (op: RequestOperation | null, reason = '', month: RequestMonth | null = null) =>
    stop(`${reason}${op ? `לאיזו עונה להציג ${OP_LABEL[op]}?` : 'איזו פעולה ועונה להציג?'} ${catalog.map(c => c.name).join(' / ')}`, op, op !== null, month);
  if (/^(?:תודה|תודה רבה|שלום|היי|אהלן)$/u.test(n)) return { kind: 'chat', text: 'בשמחה. אפשר לבקש סיכום עונה, מכירות חודשיות, חובות, מלאי נמוך או מלאי.', state: { ...state, pending: state.pending ? { ...state.pending, awaitingSeason: false } : null } };
  // Match whole requests. Never delete an unknown clause, an embedded marker, or negation to make a request fit.
  const hasControls = [...latest].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
  if (!n || latest.length > 800 || hasControls || [...latest].some(char => '[]{}'.includes(char)) || /(?:^|\s)(?:לא|אל|בלי|אלא)(?:\s|$)/u.test(n)) return stop(BOUNDED_REQUEST_TEXT);
  if (/^ו?תציג מלאי וסיכום של \d{4}$/u.test(n)) return stop('איזו פעולה להציג קודם, מלאי או סיכום?');
  let op: RequestOperation | null = null;
  let reference = '';
  let month: RequestMonth | null = null;
  let pronoun = false;
  let continuation = false;
  if (state.pending?.awaitingSeason && state.pending.operation && catalog.some(s=>normalizeRequest(s.name)===n)) {
    op=state.pending.operation;reference=n;month=state.pending.month??null;
  } else if (/^\d{4}$/u.test(n) && state.pending?.awaitingSeason && state.pending.operation) {
    op = state.pending.operation; reference = n; month = state.pending.month ?? null;
  } else if (n === 'תציג את המלאי שלה') {
    op = 'inventory'; pronoun = true;
  } else if (READ_SEASON_CONTINUATION.test(n)) {
    continuation = true; reference = n.slice(n.indexOf('בעונה'));
    if (state.pending) return ask(state.pending.operation, 'הבקשה הקודמת עוד לא נפתרה. ', state.pending.month ?? null);
    op = state.success?.operation ?? null;
    if (!op) return ask(null);
    // Debt has no per-season meaning, so a season switch after it gets the fixed explanation.
    if (op === 'customer_debt') return stop(DEBT_ALL_SEASONS_TEXT);
    month = state.success?.month ?? null;
  } else {
    // Longer prefixes first: "תציג מכירות לפי חודש" before "תציג מכירות", "תן סיכום חודשי" before "תן סיכום".

    const text = n.startsWith('ו') ? n.slice(1) : n;
    const form = READ_REQUEST_FORMS.find(([prefix]) => text === prefix || text.startsWith(`${prefix} `));
    if (!form) return stop(BOUNDED_REQUEST_TEXT);
    let rest = text.slice(form[0].length).trim();
    let introduced = false;
    if (rest.startsWith('של ')) { rest = rest.slice(3); introduced = true; }
    else if (rest.startsWith('בעונת ')) { rest = rest.slice(6); introduced = true; }
    if (form[1] === 'customer_debt') {
      if (rest) {
        const mentionsSeason = rest.includes('עונה') || /\b\d{4}\b/u.test(rest) || catalog.some(c => normalizeRequest(c.name) === rest);
        return stop(mentionsSeason ? DEBT_ALL_SEASONS_TEXT : BOUNDED_REQUEST_TEXT);
      }
      // The frame anchors on a real catalog season (validated below like every frame) even though
      // the debt read itself is season-independent.
      const anchor = catalog.find(c => c.id === current) ?? catalog[0];
      if (!anchor) return stop(BOUNDED_REQUEST_TEXT);
      return { kind: 'data', frame: { operation: 'customer_debt', seasonId: anchor.id, appId: current, scope: 'all', month: null }, state };
    }
    if (form[1] === 'monthly_single') {
      const parsed = parseMonthReference(rest, nowMs);
      if (!parsed) return stop(BOUNDED_REQUEST_TEXT);
      op = 'monthly_sales'; month = parsed.month; rest = parsed.rest;
      if (rest.startsWith('של ')) rest = rest.slice(3);
      else if (rest.startsWith('בעונת ')) rest = rest.slice(6);
      reference = rest;
    } else {
      op = form[1]; reference = rest;
      if (!introduced && reference && !RELATIVE_SEASON.test(reference)) return stop(BOUNDED_REQUEST_TEXT);
    }
  }
  if (!op) return ask(null);
  const provenOperation = op;
  // Fully explicit month+year without season words: the month picks its catalog season by range.
  if (provenOperation === 'monthly_sales' && month && month.explicitYear && !reference) {
    const name = MONTH_NAMES_HE[month.m - 1];
    const matches = catalog.filter(c => yearsForMonth(c, month.m).includes(month.y));
    if (matches.length === 0) return stop(`חודש ${name} ${month.y} לא נמצא בטווח עונות הבדיקה. לא נקראו נתונים.`);
    if (matches.length > 1) return ask(provenOperation, '', month);
    return { kind: 'data', frame: { operation: 'monthly_sales', seasonId: matches[0].id, appId: current, scope: 'all', month }, state };
  }
  let selected: AssistantSeason | undefined;
  const exact = reference ? catalog.filter(s => normalizeRequest(s.name) === reference || String(s.year) === reference) : [];
  if (exact.length > 1) return ask(provenOperation, '', month);
  if (exact.length === 1) selected = exact[0];
  else if (/^\d{4}$/u.test(reference)) return ask(provenOperation, 'העונה המבוקשת אינה זמינה בניסוי הזה. ', month);
  else if (reference === 'בעונה הפתוחה' || reference === 'בעונה הנוכחית') selected = catalog.find(c => c.id === current);
  else if (!reference || reference === 'בעונה האחרת' || reference === 'בעונה הקודמת') {
    if (state.pending) return ask(provenOperation, 'הבקשה הקודמת עוד לא נפתרה. ', month);
    if (state.success && state.success.appId !== current) return ask(provenOperation, 'המסך השתנה מאז התשובה הקודמת. ', month);
    if (pronoun && !state.success) return ask(provenOperation, '', month);
    const base = catalog.find(c => c.id === (state.success?.seasonId ?? current));
    if (!base) return ask(provenOperation, '', month);
    if (reference === 'בעונה האחרת') {
      const others = catalog.filter(c => c.id !== base.id);
      if (others.length !== 1) return ask(provenOperation, '', month);
      selected = others[0];
    } else if (reference === 'בעונה הקודמת') {
      const earlier = catalog.filter(c => c.categoryId === base.categoryId && c.year < base.year);
      const nearest = Math.max(...earlier.map(c => c.year));
      const candidates = earlier.filter(c => c.year === nearest);
      if (!candidates.length) return ask(provenOperation, 'אין עונה קודמת זמינה באותה קטגוריה. ', month);
      if (candidates.length !== 1) return ask(provenOperation, '', month);
      selected = candidates[0];
    } else selected = base;
  } else {
    // Full names only. Multiple years and partial labels receive clarification, never a partial match or a read.
    if (/\b(?:19|20|21)\d{2}\b.*\b(?:19|20|21)\d{2}\b/u.test(reference) || catalog.some(c => normalizeRequest(c.name).startsWith(reference + ' '))) return ask(provenOperation, '', month);
    return stop(BOUNDED_REQUEST_TEXT);
  }
  if (!selected) return ask(provenOperation, '', month);
  if (continuation && !state.success) return ask(null);
  let outMonth = month;
  if (provenOperation === 'monthly_sales' && outMonth && outMonth.explicitYear && reference && !yearsForMonth(selected, outMonth.m).includes(outMonth.y)) {
    // An explicitly named season and an explicit month must actually intersect.
    return stop(`חודש ${MONTH_NAMES_HE[outMonth.m - 1]} ${outMonth.y} לא נמצא בטווח העונה ${selected.name}. לא נקראו נתונים.`);
  }
  if (provenOperation === 'monthly_sales' && outMonth && !outMonth.explicitYear) {
    // A yearless month ("בספטמבר") takes its year from the selected season's range. Zero matches:
    // the month is outside the season. Two: only an explicit year disambiguates.
    const years = yearsForMonth(selected, outMonth.m);
    const name = MONTH_NAMES_HE[outMonth.m - 1];
    if (years.length === 0) return stop(`חודש ${name} לא נמצא בטווח העונה ${selected.name}. לא נקראו נתונים.`);
    if (years.length !== 1) return stop(`באיזו שנה התכוונת לחודש ${name}? אפשר לכתוב למשל "כמה מכרתי ב${name} ${years[0]}". לא נקראו נתונים.`);
    outMonth = { ...outMonth, y: years[0] };
  }
  return { kind: 'data', frame: { operation: provenOperation, seasonId: selected.id, appId: current, scope: 'all', month: outMonth }, state };
}
