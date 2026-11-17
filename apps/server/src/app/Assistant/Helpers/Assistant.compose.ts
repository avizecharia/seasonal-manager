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

/** Strict schema for the one provider call. The server validates the answer itself whatever the provider does. */
export const COMPOSE_SCHEMA = {
  type: 'object',
  properties: {
    lead: { type: 'string' },
    refs: { type: 'array', items: { type: 'string', enum: [...REFS] } },
    tail: { type: 'string' },
  },
  required: ['lead', 'refs', 'tail'],
  additionalProperties: false,
};

export const RESPONSE_FORMAT = { type: 'json_schema', json_schema: { name: 'assistant_reply', strict: true, schema: COMPOSE_SCHEMA } };

export const COMPOSE_SYSTEM_PROMPT = [
  'אתה עוזר ניסיוני באפליקציית ניהול עסק עונתי, ומשוחח בעברית טבעית וקצרה. אתה לא רואה שום נתוני עסק ולא יכול לבצע פעולות או לשנות דבר.',
  'התשובה שלך היא JSON בלבד עם שלושה שדות: lead, refs, tail.',
  'כדי להראות נתונים, מלא ב-refs את מה שצריך להציג. השרת יציג את הנתונים בעצמו, עם שם השדה וערכו. אפשרויות: summary.revenue (הכנסות), summary.goodsCost (עלות סחורה), summary.consignmentOwed (חוב קונסיגנציה), summary.expenses (הוצאות), summary.profit (רווח), summary.spoilageLoss (הפסד מפחת), summary.paymentsReceived (תשלומים שהתקבלו), summary.paymentsDelivered (תשלומים שנמסרו), summary.all (כל הסיכום), inventory.table (טבלת המלאי: מוצר, סוג, דרגה, פיזי, שמור וזמין). כל זה של עונת בדיקה מדומה אחת וקבועה. שאלה משולבת: שים את כל ה-refs הדרושים באותה תשובה.',
  'lead: משפט פתיחה קצר ונייטרלי, למשל "הנה מה שביקשת". tail: שאלת המשך קצרה שמסתיימת בסימן שאלה, או ריקה. כל אחד מהם יכול להיות ריק.',
  'כללים קשיחים: בלי ספרות ובלי מספרים במילים, בלי סכומים, בלי הערכות או מסקנות על הנתונים (למשל האם משהו גבוה, נמוך, מספיק, חסר, רווחי או מפסיד), בלי ציון שיש או אין משהו, ובלי לחזור על ערכים מהשיחה. התשובות הקודמות בשיחה מופיעות עם סימונים בסוגריים מרובעים: כך מסומנים נתונים שכבר הוצגו. אל תכתוב סימונים כאלה בטקסט.',
  'ספקים, מחירים, לקוחות, הזמנות, עונות אחרות וכל פעולה או שינוי נתונים אינם זמינים: ב-lead כתוב בקצרה שאי אפשר להציג את זה בשלב הזה, וב-refs השאר ריק. שיחה כללית או הבהרה: lead ו-tail בלבד, refs ריק.',
].join(' ');

export const FALLBACK_TEXT = 'לא הצלחתי לנסח תשובה בטוחה. אפשר לנסות לשאול שוב, למשל על סיכום העונה או על המלאי.';
export const FALLBACK_PROVIDER = '[לא נוצרה תשובה]';
export const FETCH_FAILED_TEXT = 'לא הצלחתי לקרוא את הנתונים עכשיו. אפשר לנסות שוב בעוד רגע.';
export const FETCH_FAILED_PROVIDER = '[הנתונים לא נקראו]';
export const OLD_ANSWER_STUB = '[תשובה קודמת]';

export interface ComposeOutput { lead: string; refs: Ref[]; tail: string }

const WORDS = [
  'יש', 'אין', 'מספיק', 'חסר', 'חסרים', 'רווח', 'רווחי', 'רווחים', 'הפסד', 'מפסיד', 'גבוה', 'נמוך', 'יותר', 'פחות', 'הכי', 'מצוין', 'טוב', 'רע', 'בעיה', 'עלה', 'ירד',
  'אלף', 'מיליון', 'מאה', 'מאות', 'אחוז', 'אחוזים', 'אפס', 'אחד', 'אחת', 'שניים', 'שתיים', 'שני', 'שתי', 'שלוש', 'שלושה', 'ארבע', 'ארבעה', 'חמש', 'חמישה', 'שש', 'שישה', 'שבע', 'שבעה', 'שמונה', 'תשע', 'תשעה', 'עשר', 'עשרה', 'עשרים',
  'שקל', 'שקלים', 'הכל', 'הכול', 'תקין', 'שגוי', 'נכון', 'מעל', 'מתחת', 'סכום',
];
/** A heuristic that lowers the risk of claims in free text. It is not a guarantee. Hebrew prefixes (ו ה ב ל מ כ ש) are allowed before a word. */
export const BANNED = new RegExp(`(?<![\\p{L}])[והבלמכש]{0,3}(?:${WORDS.join('|')})(?![\\p{L}])`, 'u');
const BAD_CHARS = /[\p{Nd}\u20aa$%€£*#|`[\]{}<>\\_~^=]|https?:|www\./u;

function textOk(t: string, isTail: boolean): boolean {
  if (t.length > MAX_TEXT) return false;
  if (t === '') return true;
  if (BAD_CHARS.test(t) || BANNED.test(t) || /\p{Cc}/u.test(t)) return false;
  if (isTail && !t.endsWith('?')) return false;
  return true;
}

/** Strict parse of the provider's content. Anything unexpected returns null and the server answers with a fixed fallback. */
export function parseCompose(content: unknown): ComposeOutput | null {
  if (typeof content !== 'string') return null;
  let o: unknown;
  try { o = JSON.parse(content); } catch { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const keys = Object.keys(o).sort().join(',');
  if (keys !== 'lead,refs,tail') return null;
  const { lead, refs, tail } = o as { lead: unknown; refs: unknown; tail: unknown };
  if (typeof lead !== 'string' || typeof tail !== 'string' || !Array.isArray(refs)) return null;
  if (refs.length > REFS.length || refs.some((r) => typeof r !== 'string' || !REF_SET.has(r))) return null;
  if (new Set(refs).size !== refs.length) return null;
  const l = lead.trim();
  const t = tail.trim();
  if (!textOk(l, false) || !textOk(t, true)) return null;
  if (!l && !t && refs.length === 0) return null;
  return { lead: l, refs: refs as Ref[], tail: t };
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

export function renderInventory(v: InventoryView): string {
  const head = `מלאי (${SCOPE_LABEL}):`;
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
export function providerText(out: ComposeOutput): string {
  return [out.lead, out.refs.map((r) => `[${r}]`).join(' '), out.tail].filter(Boolean).join(' ');
}
