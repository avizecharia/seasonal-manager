import { createHmac, timingSafeEqual } from 'crypto';
import { AssistantHistoryItem } from './Assistant.engine';
import { AssistantSeason } from './Assistant.season';

export type RequestOperation = 'inventory' | 'summary';
export interface RequestFrame { operation: RequestOperation; seasonId: number; appId: number | null; scope: 'all' }
export interface RequestState { version: 1; success: RequestFrame | null; pending: { operation: RequestOperation | null; awaitingSeason: boolean } | null }
export type RequestResolution = { kind: 'data'; frame: RequestFrame; state: RequestState } | { kind: 'stop' | 'chat'; text: string; state: RequestState };
const EMPTY = (): RequestState => ({ version: 1, success: null, pending: null });
const TAG = /\[request-state:([A-Za-z0-9_-]{1,1600})\.([A-Za-z0-9_-]{43})\]/g;
export interface RequestStateAuth { secret: string; owner: number; since: number }
const signState = (payload: string, auth: RequestStateAuth) => {
  if (auth.secret.length < 32 || !Number.isSafeInteger(auth.owner) || !Number.isSafeInteger(auth.since)) throw new Error('state signing unavailable');
  return createHmac('sha256', auth.secret).update(`assistant-request-v1:${auth.owner}:${auth.since}:${payload}`).digest('base64url');
};
const operation = (v: unknown): v is RequestOperation => v === 'inventory' || v === 'summary';
const id = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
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
    if (saved !== null && (!saved || Object.keys(saved).sort().join() !== 'appId,operation,scope,seasonId' || !operation(saved.operation) || saved.scope !== 'all' || !id(saved.seasonId) || !catalog.some(c => c.id === saved.seasonId) || saved.appId !== null && !id(saved.appId))) return invalid();
    if (s.pending !== null && (!s.pending || Object.keys(s.pending).sort().join() !== 'awaitingSeason,operation' || s.pending.operation !== null && !operation(s.pending.operation) || typeof s.pending.awaitingSeason !== 'boolean' || s.pending.awaitingSeason && s.pending.operation === null)) return invalid();
    return s;
  } catch { return invalid(); }
}
export const BOUNDED_REQUEST_TEXT = 'הניסוח הזה עדיין לא נתמך במסלול הבדיקה. אפשר לבקש "תציג מלאי של 2026" או "תן סיכום של 2025". לא נקראו נתונים.';
export function resolveRequest(latest: string, catalog: AssistantSeason[], currentId: number | undefined, state: RequestState): RequestResolution {
  const n = normalizeRequest(latest);
  const current = currentId ?? null;
  const stop = (text: string, op: RequestOperation | null = null, awaitingSeason = false): RequestResolution => ({ kind: 'stop', text, state: { ...state, pending: { operation: op, awaitingSeason } } });
  const ask = (op: RequestOperation | null, reason = '') => stop(`${reason}${op ? `לאיזו עונה להציג ${op === 'inventory' ? 'מלאי' : 'סיכום'}?` : 'איזו פעולה ועונה להציג?'} ${catalog.map(c => c.name).join(' / ')}`, op, op !== null);
  if (/^(?:תודה|תודה רבה|שלום|היי|אהלן)$/u.test(n)) return { kind: 'chat', text: 'בשמחה. אפשר לבקש סיכום עונה או מלאי.', state: { ...state, pending: state.pending ? { ...state.pending, awaitingSeason: false } : null } };
  // Match whole requests. Never delete an unknown clause, an embedded marker, or negation to make a request fit.
  const hasControls = [...latest].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
  if (!n || latest.length > 800 || hasControls || [...latest].some(char => '[]{}'.includes(char)) || /(?:^|\s)(?:לא|אל|בלי|אלא)(?:\s|$)/u.test(n)) return stop(BOUNDED_REQUEST_TEXT);
  if (/^ו?תציג מלאי וסיכום של \d{4}$/u.test(n)) return stop('איזו פעולה להציג קודם, מלאי או סיכום?');
  let op: RequestOperation | null = null;
  let reference = '';
  let pronoun = false;
  let continuation = false;
  if (/^\d{4}$/u.test(n) && state.pending?.awaitingSeason && state.pending.operation) {
    op = state.pending.operation; reference = n;
  } else if (n === 'תציג את המלאי שלה') {
    op = 'inventory'; pronoun = true;
  } else if (/^(?:ומה בעונה|ובעונה) (?:הקודמת|האחרת)$/u.test(n)) {
    continuation = true; reference = n.slice(n.indexOf('בעונה'));
    if (state.pending) return ask(state.pending.operation, 'הבקשה הקודמת עוד לא נפתרה. ');
    op = state.success?.operation ?? null;
    if (!op) return ask(null);
  } else {
    const forms: [string, RequestOperation][] = [ ['תציג את המלאי', 'inventory'], ['תציג מלאי', 'inventory'], ['מה המלאי', 'inventory'], ['תן את הסיכום', 'summary'], ['תן סיכום', 'summary'], ['תציג סיכום', 'summary'], ['התכוונתי למלאי', 'inventory'], ['התכוונתי לסיכום', 'summary'] ];
    const text = n.startsWith('ו') ? n.slice(1) : n;
    const form = forms.find(([prefix]) => text === prefix || text.startsWith(`${prefix} `));
    if (!form) return stop(BOUNDED_REQUEST_TEXT);
    op = form[1]; reference = text.slice(form[0].length).trim();
    if (reference.startsWith('של ')) reference = reference.slice(3);
    else if (reference.startsWith('בעונת ')) reference = reference.slice(6);
    else if (reference && !/^בעונה (?:האחרת|הקודמת|הנוכחית|הפתוחה)$/u.test(reference)) return stop(BOUNDED_REQUEST_TEXT);
  }
  if (!op) return ask(null);
  const provenOperation = op;
  let selected: AssistantSeason | undefined;
  const exact = reference ? catalog.filter(s => normalizeRequest(s.name) === reference || String(s.year) === reference) : [];
  if (exact.length > 1) return ask(provenOperation);
  if (exact.length === 1) selected = exact[0];
  else if (/^\d{4}$/u.test(reference)) return ask(provenOperation, 'העונה המבוקשת אינה זמינה בניסוי הזה. ');
  else if (reference === 'בעונה הפתוחה' || reference === 'בעונה הנוכחית') selected = catalog.find(c => c.id === current);
  else if (!reference || reference === 'בעונה האחרת' || reference === 'בעונה הקודמת') {
    if (state.pending) return ask(provenOperation, 'הבקשה הקודמת עוד לא נפתרה. ');
    if (state.success && state.success.appId !== current) return ask(provenOperation, 'המסך השתנה מאז התשובה הקודמת. ');
    if (pronoun && !state.success) return ask(provenOperation);
    const base = catalog.find(c => c.id === (state.success?.seasonId ?? current));
    if (!base) return ask(provenOperation);
    if (reference === 'בעונה האחרת') {
      const others = catalog.filter(c => c.id !== base.id);
      if (others.length !== 1) return ask(provenOperation);
      selected = others[0];
    } else if (reference === 'בעונה הקודמת') {
      const earlier = catalog.filter(c => c.categoryId === base.categoryId && c.year < base.year);
      const nearest = Math.max(...earlier.map(c => c.year));
      const candidates = earlier.filter(c => c.year === nearest);
      if (!candidates.length) return ask(provenOperation, 'אין עונה קודמת זמינה באותה קטגוריה. ');
      if (candidates.length !== 1) return ask(provenOperation);
      selected = candidates[0];
    } else selected = base;
  } else {
    // Full names only. Multiple years and partial labels receive clarification, never a partial match or a read.
    if (/\b(?:19|20|21)\d{2}\b.*\b(?:19|20|21)\d{2}\b/u.test(reference) || catalog.some(c => normalizeRequest(c.name).startsWith(reference + ' '))) return ask(provenOperation);
    return stop(BOUNDED_REQUEST_TEXT);
  }
  if (!selected) return ask(provenOperation);
  if (continuation && !state.success) return ask(null);
  return { kind: 'data', frame: { operation: provenOperation, seasonId: selected.id, appId: current, scope: 'all' }, state };
}
