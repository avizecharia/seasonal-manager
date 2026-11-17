import { InventoryView, SCOPE_LABEL, SEASON_SUMMARY_FIELDS, SummaryField } from './Assistant.tools';

/**
 * The model writes the conversation; the server writes every business fact.
 * The model never sees business data. It names what to show with refs from this fixed catalog, and the server renders
 * the labels, values and product names from its own fetch. Free text is limited to a short lead and a short closing question.
 */
export const SUMMARY_LABELS: Record<SummaryField, string> = {
  revenue: 'הכנסות',
  goodsCost: 'עלות סחורה',
  consignmentOwed: 'חוב קונסיגנציה',
  expenses: 'הוצאות',
  profit: 'רווח',
  spoilageLoss: 'הפסד מפחת',
  paymentsReceived: 'תשלומים שהתקבלו',
  paymentsDelivered: 'תשלומים שנמסרו',
};

export const REFS = [...SEASON_SUMMARY_FIELDS.map((f) => `summary.${f}`), 'summary.all', 'inventory.table'] as const;
export type Ref = (typeof REFS)[number];
const REF_SET = new Set<string>(REFS);

export const MAX_TEXT = 200;

export const INTENTS = ['show_data', 'unsupported_supplier_price', 'unsupported_other', 'needs_product', 'chat'] as const;
export type Intent = (typeof INTENTS)[number];
export const MAX_PRODUCT_QUERY = 40;

/** Strict schema for the one provider call. The server validates the answer itself whatever the provider does. */
export const COMPOSE_SCHEMA = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: [...INTENTS] },
    lead: { type: 'string' },
    refs: { type: 'array', items: { type: 'string', enum: [...REFS] } },
    product_query: { type: 'string' },
    tail: { type: 'string' },
  },
  required: ['intent', 'lead', 'refs', 'product_query', 'tail'],
  additionalProperties: false,
};

export const RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'assistant_reply', strict: true, schema: COMPOSE_SCHEMA } };

export const COMPOSE_SYSTEM_PROMPT = [
  'אתה עוזר ניסיוני באפליקציית ניהול עסק עונתי, ומשוחח בעברית טבעית וקצרה. אתה לא רואה שום נתוני עסק ולא יכול לבצע פעולות או לשנות דבר.',
  'התשובה שלך היא JSON בלבד עם חמישה שדות: intent, lead, refs, product_query, tail.',
  'intent קובע מה סוג הבקשה: show_data (המשתמש מבקש להציג סיכום עונה או מלאי), unsupported_supplier_price (שואלים על ספקים או מחירים), unsupported_other (לקוחות, הזמנות, עונות אחרות או כל פעולה או שינוי נתונים), needs_product (ההודעה האחרונה מתייחסת למוצר מסוים בלי לציין את שמו, למשל "שלו" או "אותם", ואי אפשר לדעת איזה), chat (שיחה כללית או הבהרה בלי נתונים). עבור unsupported_*, needs_product ו-chat השאר refs ריק; עבור unsupported_* ו-needs_product השרת ישיב בעצמו בנוסח קבוע.',
  'כדי להראות נתונים (show_data), מלא ב-refs את מה שצריך להציג. השרת יציג את הנתונים בעצמו, עם שם השדה וערכו. אפשרויות: summary.revenue (הכנסות), summary.goodsCost (עלות סחורה), summary.consignmentOwed (חוב קונסיגנציה), summary.expenses (הוצאות), summary.profit (רווח), summary.spoilageLoss (הפסד מפחת), summary.paymentsReceived (תשלומים שהתקבלו), summary.paymentsDelivered (תשלומים שנמסרו), summary.all (כל הסיכום), inventory.table (טבלת המלאי: מוצר, סוג, דרגה, פיזי, שמור וזמין). כל זה של עונת בדיקה מדומה אחת וקבועה. שאלה משולבת: שים את כל ה-refs הדרושים באותה תשובה.',
  'product_query: אם ההודעה האחרונה של המשתמש מבקשת מלאי של מוצר מסוים, כתוב כאן את המילים של המוצר בדיוק כפי שהמשתמש כתב אותן בהודעה האחרונה שלו (העתק, בלי לתקן ובלי לנחש). אחרת השאר ריק. אל תשתמש במוצר שהוזכר בהודעות קודמות.',
  'lead: משפט פתיחה קצר ונייטרלי, למשל "הנה מה שביקשת". tail: שאלת המשך קצרה שמסתיימת בסימן שאלה, או ריקה. כל אחד מהם יכול להיות ריק. בלי ספרות ובלי מספרים במילים, בלי סכומים, בלי הערכות או מסקנות על הנתונים (למשל האם משהו גבוה, נמוך, מספיק, חסר, רווחי או מפסיד), בלי לכתוב אם יש או אין משהו, ובלי לחזור על ערכים מהשיחה. התשובות הקודמות בשיחה מופיעות עם סימונים בסוגריים מרובעים: כך מסומנים נתונים שכבר הוצגו. אל תכתוב סימונים כאלה בטקסט.',
].join(' ');

export const FALLBACK_TEXT = 'הייתה תקלה בניסוח התשובה, לא בבקשה שלך. אפשר לנסות שוב או לנסח אחרת.';
export const FALLBACK_PROVIDER = '[לא נוצרה תשובה]';
export const REFUSAL_SUPPLIER_PRICE = 'אין לי כרגע גישה לספקים ולמחירים. אפשר להציג סיכום עונה או מלאי של עונת הבדיקה.';
export const REFUSAL_OTHER = 'את זה אי אפשר לעשות כרגע: אין לי גישה ללקוחות, להזמנות, לעונות אחרות או לשינוי נתונים. אפשר להציג סיכום עונה או מלאי של עונת הבדיקה.';
export const REFUSAL_SUPPLIER_PRICE_PROVIDER = '[הסבר: אין גישה לספקים ולמחירים]';
export const REFUSAL_OTHER_PROVIDER = '[הסבר: מידע או פעולה לא זמינים]';
export const NEEDS_PRODUCT_PROVIDER = '[שאלת הבהרה על מוצר]';
export const NO_PRODUCT_PROVIDER = '[לא נמצא מוצר]';
export const CLARIFY_PRODUCT_PROVIDER = '[שאלת הבהרה על מוצר]';
export const FETCH_FAILED_TEXT = 'לא הצלחתי לקרוא את הנתונים עכשיו. אפשר לנסות שוב בעוד רגע.';
export const FETCH_FAILED_PROVIDER = '[הנתונים לא נקראו]';
export const OLD_ANSWER_STUB = '[תשובה קודמת]';

export interface ComposeOutput { intent: Intent; lead: string; refs: Ref[]; productQuery: string; tail: string }
export type ComposeParse = { ok: true; out: ComposeOutput } | { ok: false; reason: string };

const WORDS = [
  'יש', 'אין', 'מספיק', 'חסר', 'חסרים', 'רווח', 'רווחי', 'רווחים', 'הפסד', 'מפסיד', 'גבוה', 'נמוך', 'יותר', 'פחות', 'הכי', 'מצוין', 'טוב', 'רע', 'בעיה', 'עלה', 'ירד',
  'אלף', 'מיליון', 'מאה', 'מאות', 'אחוז', 'אחוזים', 'אפס', 'אחד', 'אחת', 'שניים', 'שתיים', 'שני', 'שתי', 'שלוש', 'שלושה', 'ארבע', 'ארבעה', 'חמש', 'חמישה', 'שש', 'שישה', 'שבע', 'שבעה', 'שמונה', 'תשע', 'תשעה', 'עשר', 'עשרה', 'עשרים',
  'שקל', 'שקלים', 'הכל', 'הכול', 'תקין', 'שגוי', 'נכון', 'מעל', 'מתחת', 'סכום',
];
/** A heuristic that lowers the risk of claims in free text. It is not a guarantee. Hebrew prefixes (ו ה ב ל מ כ ש) are allowed before a word. */
export const BANNED = new RegExp(`(?<![\\p{L}])[והבלמכש]{0,3}(?:${WORDS.join('|')})(?![\\p{L}])`, 'u');
const BAD_QUERY = /[\u0000-\u001f\[\]{}<>\\|`*#_~^=]|https?:|www\./u;
const BAD_CHARS = /[\p{Nd}\u20aa$%€£*#|`[\]{}<>\\_~^=]|https?:|www\./u;

function textOk(t: string, isTail: boolean): boolean {
  if (t.length > MAX_TEXT) return false;
  if (t === '') return true;
  if (BAD_CHARS.test(t) || BANNED.test(t) || /\p{Cc}/u.test(t)) return false;
  if (isTail && !t.endsWith('?')) return false;
  return true;
}

/** Strict parse of the provider's content. Anything unexpected is rejected with a reason code (never the model's text), and the server answers with a fixed message. */
export function parseComposeDetailed(content: unknown): ComposeParse {
  const no = (reason: string): ComposeParse => ({ ok: false, reason });
  if (typeof content !== 'string') return no('not_string');
  let o: unknown;
  try { o = JSON.parse(content); } catch { return no('not_json'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return no('not_object');
  if (Object.keys(o).sort().join(',') !== 'intent,lead,product_query,refs,tail') return no('keys');
  const { intent, lead, refs, product_query: pq, tail } = o as Record<string, unknown>;
  if (typeof intent !== 'string' || !(INTENTS as readonly string[]).includes(intent)) return no('intent');
  if (typeof lead !== 'string' || typeof tail !== 'string' || typeof pq !== 'string' || !Array.isArray(refs)) return no('types');
  if (refs.length > REFS.length || refs.some((r) => typeof r !== 'string' || !REF_SET.has(r))) return no('refs');
  if (new Set(refs).size !== refs.length) return no('refs_dup');
  const query = pq.trim();
  if (query.length > MAX_PRODUCT_QUERY || BAD_QUERY.test(query)) return no('product_query');
  const kind = intent as Intent;
  if (kind === 'show_data') {
    if (refs.length === 0) return no('show_data_without_refs');
    if (query && !refs.includes('inventory.table')) return no('query_without_inventory');
    const l = lead.trim();
    const t = tail.trim();
    if (!textOk(l, false)) return no('lead_guard');
    if (!textOk(t, true)) return no('tail_guard');
    return { ok: true, out: { intent: kind, lead: l, refs: refs as Ref[], productQuery: query, tail: t } };
  }
  if (refs.length > 0) return no('refs_with_non_data_intent');
  if (kind === 'chat') {
    const l = lead.trim();
    const t = tail.trim();
    if (!textOk(l, false)) return no('lead_guard');
    if (!textOk(t, true)) return no('tail_guard');
    if (!l && !t) return no('empty_chat');
    return { ok: true, out: { intent: kind, lead: l, refs: [], productQuery: '', tail: t } };
  }
  // unsupported_* and needs_product: the server writes the whole answer, so the model's free text is not used at all.
  return { ok: true, out: { intent: kind, lead: '', refs: [], productQuery: '', tail: '' } };
}

export function parseCompose(content: unknown): ComposeOutput | null {
  const r = parseComposeDetailed(content);
  return r.ok ? r.out : null;
}

/** Numbers are shown by the server, isolated so a minus sign stays on the left of the digits in right-to-left text. */
export function formatNumber(n: number): string {
  const s = Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `\u2066${n < 0 ? '-' : ''}${s}\u2069`;
}
const money = (n: number) => `\u2066${n < 0 ? '-' : ''}${Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₪\u2069`;

export function summaryFields(refs: Ref[]): SummaryField[] {
  if (refs.includes('summary.all')) return [...SEASON_SUMMARY_FIELDS];
  return refs.filter((r): r is `summary.${SummaryField}` => r.startsWith('summary.') && r !== 'summary.all').map((r) => r.slice(8) as SummaryField);
}

export function renderSummary(values: Record<SummaryField, number>, fields: SummaryField[]): string {
  return [`סיכום העונה (${SCOPE_LABEL}):`, ...fields.map((f) => `${SUMMARY_LABELS[f]}: ${money(values[f])}`)].join('\n');
}

export function renderInventory(v: InventoryView, productName?: string): string {
  const head = productName ? `מלאי של ${productName} (${SCOPE_LABEL}):` : `מלאי (${SCOPE_LABEL}):`;
  if (v.items.length === 0) return `${head}\nלא נמצאו מוצרים להצגה.`;
  const lines = v.items.map((r, i) => {
    const kind = [r.species, r.grade].filter(Boolean).join(' ');
    return `${i + 1}. ${r.product || 'ללא שם'}${kind ? ` (${kind})` : ''}: פיזי ${formatNumber(r.physical)}, שמור ${formatNumber(r.reserved)}, זמין ${formatNumber(r.available)}`;
  });
  const notes: string[] = [];
  if (v.truncated) notes.push(`מוצגות ${v.returnedRows} מתוך ${v.totalRows} שורות.`);
  if (v.invalidRows > 0) notes.push(`${v.invalidRows} שורות הושמטו כי הנתונים בהן לא תקינים.`);
  if (v.mismatchRows > 0) notes.push(`${v.mismatchRows} שורות נראות לא עקביות (פיזי שונה מזמין ועוד שמור).`);
  return [head, ...lines, ...notes].join('\n');
}

/** The provider's copy of an answer carries ref markers in place of every server value, so no business value goes back to it. */
export function providerText(out: ComposeOutput, extraMarkers: string[] = []): string {
  return [out.lead, out.refs.map((r) => `[${r}]`).join(' '), ...extraMarkers, out.tail].filter(Boolean).join(' ');
}
