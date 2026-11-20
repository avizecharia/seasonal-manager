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

export const REFS = [...SEASON_SUMMARY_FIELDS.map((f) => `summary.${f}`), 'summary.all', 'inventory.table', 'sales.monthly', 'debts.customers', 'inventory.low-stock'] as const;
export type Ref = (typeof REFS)[number];
const REF_SET = new Set<string>(REFS);

export const MAX_TEXT = 200;

export const PART_KINDS = ['show_data', 'unsupported_supplier_price', 'unsupported_other', 'needs_product'] as const;
export type PartKind = (typeof PART_KINDS)[number];
export const MAX_PARTS = 4;
export const MAX_PRODUCT_QUERY = 40;
export const PRODUCT_SOURCES = ['none', 'message', 'last_shown'] as const;
export type ProductSource = (typeof PRODUCT_SOURCES)[number];

/**
 * Strict schema for the one provider call. A request is split into parts; each part names its kind, what to show and the words of the
 * product, if any, and where that product comes from (the user's words, or the product the server showed last). Plain conversation has no parts and uses lead/tail. The server validates everything itself.
 */
export const COMPOSE_SCHEMA = {
  type: 'object',
  properties: {
    lead: { type: 'string' },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...PART_KINDS] },
          refs: { type: 'array', items: { type: 'string', enum: [...REFS] } },
          product_query: { type: 'string' },
          product_source: { type: 'string', enum: [...PRODUCT_SOURCES] },
        },
        required: ['kind', 'refs', 'product_query', 'product_source'],
        additionalProperties: false,
      },
    },
    tail: { type: 'string' },
  },
  required: ['lead', 'parts', 'tail'],
  additionalProperties: false,
};

export const RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'assistant_reply', strict: true, schema: COMPOSE_SCHEMA } };

export const COMPOSE_SYSTEM_PROMPT = [
  'אתה עוזר ניסיוני באפליקציית ניהול עסק עונתי, ומשוחח בעברית טבעית וקצרה. אתה לא רואה שום נתוני עסק ולא יכול לבצע פעולות או לשנות דבר.',
  'התשובה שלך היא JSON בלבד עם שלושה שדות: lead, parts, tail.',
  'חלק את ההודעה האחרונה של המשתמש לחלקים (parts), חלק אחד לכל דבר שהוא ביקש. לכל חלק: kind, refs, product_query, product_source. אין צורך להעתיק משפטים מהשאלה.',
  'kind: show_data (מבקשים להציג סיכום עונה או מלאי), unsupported_supplier_price (שואלים על ספקים או מחירים), unsupported_other (לקוחות, הזמנות, עונות אחרות או כל פעולה או שינוי נתונים), needs_product (מתייחסים למוצר מסוים בלי לציין את שמו, למשל "שלו" או "אותם", ואי אפשר לדעת איזה). עבור כל kind חוץ מ-show_data השאר refs ו-product_query ריקים ו-product_source none. אם יש בהודעה גם בקשה נתמכת וגם בקשה שלא נתמכת, צור חלק נפרד לכל אחת. שיחה כללית, הבהרה או הסבר בלי נתונים: parts ריק, ורק lead ו-tail.',
  'ב-show_data מלא refs במה שצריך להציג. השרת יציג את הנתונים בעצמו, עם שם השדה וערכו. אפשרויות: summary.revenue (הכנסות), summary.goodsCost (עלות סחורה), summary.consignmentOwed (חוב קונסיגנציה), summary.expenses (הוצאות), summary.profit (רווח), summary.spoilageLoss (הפסד מפחת), summary.paymentsReceived (תשלומים שהתקבלו), summary.paymentsDelivered (תשלומים שנמסרו), summary.all (כל הסיכום), inventory.table (טבלת המלאי: מוצר, סוג, דרגה, פיזי, שמור וזמין), sales.monthly (מכירות העונה מקובצות לפי חודש), debts.customers (לקוחות עם חוב פתוח, יתרת כל העונות), inventory.low-stock (מוצרים במלאי נמוך: ארגזים זמינים מול סף ההתראה). כל זה של עונת בדיקה מדומה אחת וקבועה. בקשה של מלאי לכמה מוצרים: חלק נפרד לכל מוצר. אם ביקשו הסבר על מושג ולא להציג נתונים, אל תשתמש ב-show_data.',
  'product_source ב-show_data עם inventory.table: message אם המשתמש כתב שם מוצר בהודעה האחרונה (product_query: מילות המוצר כפי שכתב); last_shown אם התכוון למוצר בלי שם ("ממנו", "שלו") וגם מופיע [מוצר בפוקוס] בתשובה הקודמת של העוזר (product_query ריק); בלי הסימון הזה הפנייה בלי שם היא needs_product; none לכל המלאי. אל תנחש מוצר ואל תכתוב שם שהמשתמש לא כתב בהודעה האחרונה.',
  'lead: משפט פתיחה קצר ונייטרלי, למשל "הנה מה שביקשת". tail: שאלת המשך קצרה שמסתיימת בסימן שאלה, או ריקה. כל אחד מהם יכול להיות ריק, ואינם בשימוש אם יש חלק שאינו show_data. בלי ספרות ובלי מספרים במילים, בלי סכומים, בלי הערכות או מסקנות על הנתונים (למשל האם משהו גבוה, נמוך, מספיק, חסר, רווחי או מפסיד), בלי לכתוב אם יש או אין משהו, ובלי לחזור על ערכים מהשיחה. התשובות הקודמות בשיחה מופיעות עם סימונים בסוגריים מרובעים: כך מסומנים נתונים שכבר הוצגו. אל תכתוב סימונים כאלה בטקסט.',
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

export interface ComposePart { kind: PartKind; refs: Ref[]; productQuery: string; source: ProductSource }
export interface ComposeOutput { lead: string; parts: ComposePart[]; tail: string }
export type ComposeParse = { ok: true; out: ComposeOutput; dropped: string[] } | { ok: false; reason: string };

const WORDS = [
  'יש', 'אין', 'מספיק', 'חסר', 'חסרים', 'רווח', 'רווחי', 'רווחים', 'הפסד', 'מפסיד', 'גבוה', 'נמוך', 'יותר', 'פחות', 'הכי', 'מצוין', 'טוב', 'רע', 'בעיה', 'עלה', 'ירד',
  'אלף', 'מיליון', 'מאה', 'מאות', 'אחוז', 'אחוזים', 'אפס', 'אחד', 'אחת', 'שניים', 'שתיים', 'שני', 'שתי', 'שלוש', 'שלושה', 'ארבע', 'ארבעה', 'חמש', 'חמישה', 'שש', 'שישה', 'שבע', 'שבעה', 'שמונה', 'תשע', 'תשעה', 'עשר', 'עשרה', 'עשרים',
  'שקל', 'שקלים', 'הכל', 'הכול', 'תקין', 'שגוי', 'נכון', 'מעל', 'מתחת', 'סכום',
];
/** A heuristic that lowers the risk of claims in free text. It is not a guarantee. Hebrew prefixes (ו ה ב ל מ כ ש) are allowed before a word. */
export const BANNED = new RegExp(`(?<![\\p{L}])[והבלמכש]{0,3}(?:${WORDS.join('|')})(?![\\p{L}])`, 'u');
const BAD_QUERY = /[\p{Cc}[\]{}<>\\|`*#_~^=]|https?:|www\./u;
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
  if (Object.keys(o).sort().join(',') !== 'lead,parts,tail') return no('keys');
  const { lead, parts, tail } = o as Record<string, unknown>;
  if (typeof lead !== 'string' || typeof tail !== 'string' || !Array.isArray(parts)) return no('types');
  if (parts.length > MAX_PARTS) return no('too_many_parts');
  const out: ComposePart[] = [];
  for (const raw of parts) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return no('part_type');
    if (Object.keys(raw).sort().join(',') !== 'kind,product_query,product_source,refs') return no('part_keys');
    const { kind, refs, product_query: pq, product_source: src } = raw as Record<string, unknown>;
    if (typeof kind !== 'string' || !(PART_KINDS as readonly string[]).includes(kind)) return no('kind');
    if (typeof pq !== 'string' || typeof src !== 'string' || !Array.isArray(refs)) return no('part_types');
    if (!(PRODUCT_SOURCES as readonly string[]).includes(src)) return no('product_source');
    if (refs.length > REFS.length || refs.some((r) => typeof r !== 'string' || !REF_SET.has(r))) return no('refs');
    if (new Set(refs).size !== refs.length) return no('refs_dup');
    const q = pq.trim();
    if (q.length > MAX_PRODUCT_QUERY || BAD_QUERY.test(q)) return no('product_query');
    if (kind === 'show_data') {
      if (refs.length === 0) return no('show_data_without_refs');
      if (src !== 'none' && !refs.includes('inventory.table')) return no('source_without_inventory');
      if (src === 'message' && !q) return no('message_source_without_query');
      if (src !== 'message' && q) return no('query_without_message_source');
    } else if (kind === 'needs_product') {
      // "A product was meant but not named". The server only asks which product, so extra product fields are never used. Refs are tolerated only
      // when empty or exactly the inventory table (anything else, such as a summary figure, could be a real data request and stays rejected).
      if (refs.length > 1 || (refs.length === 1 && refs[0] !== 'inventory.table')) return no('needs_product_with_other_refs');
      out.push({ kind: 'needs_product', refs: [], productQuery: '', source: 'none' });
      continue;
    } else {
      if (refs.length > 0) return no('non_data_kind_refs');
      if (q) return no('non_data_kind_query');
      if (src !== 'none') return no('non_data_kind_source');
    }
    out.push({ kind: kind as PartKind, refs: refs as Ref[], productQuery: q, source: src as ProductSource });
  }
  // The model's free text is used only when every part is data (or there are no parts); with an unsupported part the server writes the whole answer.
  const proseUsed = out.every((p) => p.kind === 'show_data');
  let l = '';
  let t = '';
  const dropped: string[] = [];
  if (proseUsed) {
    l = lead.trim();
    t = tail.trim();
    // With data parts the sentences around them are optional decoration, so a sentence that fails its rule is dropped (never shown) and
    // the answer still goes on to the product word check and the server's own reads. In plain conversation the text is the answer, so it still rejects.
    if (!textOk(l, false)) { if (out.length === 0) return no('lead_guard'); l = ''; dropped.push('lead_guard'); }
    if (!textOk(t, true)) { if (out.length === 0) return no('tail_guard'); t = ''; dropped.push('tail_guard'); }
  }
  if (out.length === 0 && !l && !t) return no('empty');
  return { ok: true, out: { lead: l, parts: out, tail: t }, dropped };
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
export const money = (n: number) => `\u2066${n < 0 ? '-' : ''}${Math.abs(Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₪\u2069`;

export function summaryFields(refs: Ref[]): SummaryField[] {
  if (refs.includes('summary.all')) return [...SEASON_SUMMARY_FIELDS];
  return refs.filter((r): r is `summary.${SummaryField}` => r.startsWith('summary.') && r !== 'summary.all').map((r) => r.slice(8) as SummaryField);
}

export function renderSummary(values: Record<SummaryField, number>, fields: SummaryField[], scopeLabel = SCOPE_LABEL): string {
  return [`סיכום העונה (${scopeLabel}):`, ...fields.map((f) => `${SUMMARY_LABELS[f]}: ${money(values[f])}`)].join('\n');
}

export function renderInventory(v: InventoryView, productName?: string, scopeLabel = SCOPE_LABEL): string {
  const head = productName ? `מלאי של ${productName} (${scopeLabel}):` : `מלאי (${scopeLabel}):`;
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
export function providerText(lead: string, markers: string[], tail: string): string {
  return [lead, ...markers, tail].filter(Boolean).join(' ');
}

/**
 * The product the last answer showed is kept on the server inside the stored copy of that answer, as a marker with the product id.
 * It is written only by the server, read only from the assistant message right before the user's new one, checked against the user's
 * own rows of the season, and removed from every message before anything goes to the provider.
 */
const FOCUS_RE = /\[focus:(\d{1,10})\]/g;
export const focusMarker = (productId: number) => `[focus:${productId}]`;
export function readFocus(assistantText: string): number | null {
  const found = [...assistantText.matchAll(FOCUS_RE)];
  if (found.length !== 1) return null;
  const id = Number(found[0][1]);
  return Number.isSafeInteger(id) ? id : null;
}
/** The only thing the provider ever learns about the focus: a fixed token saying a single product can be referred to. No id, name or value. */
export const FOCUS_HINT = '[מוצר בפוקוס]';
export const stripFocus = (text: string) => text.split(FOCUS_HINT).join('').replace(FOCUS_RE, '').replace(/ {2,}/g, ' ').trim();
export const withFocusHint = (text: string) => `${stripFocus(text)} ${FOCUS_HINT}`.trim();
