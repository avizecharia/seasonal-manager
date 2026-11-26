import {israelDayAnchor} from '../../Shared/Helpers/BusinessDate.helpers';
import {wholeLocalCorrection} from './AssistantAction.local-correction';
import { DataSource } from 'typeorm';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';
import type { AssistantAction } from './AssistantAction.contract';

/**
 * Deterministic Hebrew interpreter that turns a chat message into PROPOSED actions.
 * It never saves, never calls a provider and never invents load-bearing values:
 * a missing or ambiguous id, price, method, status or date returns a clarification
 * question and no actions. Names resolve only inside the owner (and the current
 * season for products, orders, purchases and checks). Existing domain validation
 * stays the final authority.
 *
 * Coverage is rule based (verbs + nouns + number patterns), not open language
 * understanding. See AssistantAction.parser.spec.ts for the supported phrasings.
 *
 * Input shapes handed to the adapters (ids are numbers or {$ref}):
 *  customer.create {name,phone?,email?,type?}  supplier.create {name,phone?,email?}
 *  customer|supplier|product .update/.remove/.restore  targetId (+input fields)
 *  product.create {seasonId,supplierId,name,basePrice,species?,grade?,purchaseCost?,alertThreshold?,carryOver?}
 *  order.create = createSaleSchema exactly: {seasonId,customerId,mode,status?,lines:[{boxId,overridePrice?|overrideBoxPrice?}]}
 *    (boxes chosen as the lowest-id free boxes of the product; asks when sizes differ or stock is short)
 *  order.cancel|activate|pickup targetId = lowest sale row id of the order group
 *  purchase.create {seasonId,supplierId,type,consignmentPercent?,status,lines:[{productId,boxCount,itemsPerBox,unitCost?|boxPrice?}]}
 *  purchase.activate|remove targetId
 *  payment.customer {seasonId,customerId,method,amount,paidAt,dueDate?}  payment.supplier {...supplierId}
 *  check.redeem targetId = payment id   season.close = ApproveClosingInput {seasonId,boxIds} (exact open boxes as ClosingService lists them)
 */

/** status is optional and additive: 'recognized' (actions proposed), 'clarification' (question asked, no actions; `pending` is the
 * text to pass back as the 6th arg with the user's next message), 'unsupported' (nothing safe to propose), 'cancelled', 'unchanged'. */
export type ParserStatus = 'recognized' | 'clarification' | 'unsupported' | 'cancelled' | 'unchanged';
type Out = { actions?: AssistantAction[]; reply: string; status?: ParserStatus; pending?: string; refused?: boolean };
interface Named { id: number; name: string }
interface Catalog {
  seasonId?: number; seasonName?: string; categoryId?: number;
  customers: (Named & { archived: boolean })[]; suppliers: (Named & { archived: boolean })[]; products: (Named & { archived: boolean; supplierId: number })[];
  sales: { id: number; transactionId: string; customerId: number; status: string; pickedUp: boolean; quantity: number }[];
  purchases: { id: number; supplierId: number; status: string }[];
  /** Open (not closed) boxes of the season that no active/picked order holds. Draft orders reserve nothing. */
  freeBoxes: { id: number; productId: number; itemCount: number }[];
  /** Open boxes the Closing service would list: no sale of ANY status (drafts included) and not closed. */
  closeBoxes: number[];
  checks: { id: number; customerId?: number | null; supplierId?: number | null; amount: number; dueDate?: number | null }[];
  now: number;
}
interface Pending { kind: 'customer' | 'supplier'; name: string; ref: string }
type Ask = { ask: string };
const isAsk = (v: unknown): v is Ask => typeof v === 'object' && v !== null && 'ask' in v;

const METHODS: [RegExp, string, string][] = [
  [/מזומן|קאש/, 'cash', 'מזומן'], [/צ'?ק|שיק/, 'check', "צ'ק"], [/העברה|בנקאית/, 'bank_transfer', 'העברה בנקאית'],
  [/ביט\b/, 'bit', 'ביט'], [/אשראי|כרטיס/, 'card', 'כרטיס אשראי'],
];
const CUSTOMER_TYPES: [RegExp, string][] = [[/בית כנסת/, 'synagogue'], [/פרטי/, 'private'], [/משווק|חנות/, 'reseller'], [/קמעונאי/, 'retailer']];
const WORD_NUM: Record<string, number> = { אחד: 1, אחת: 1, שני: 2, שתי: 2, שניים: 2, שלושה: 3, שלוש: 3, ארבעה: 4, ארבע: 4, חמישה: 5, חמש: 5, שישה: 6, שש: 6, שבעה: 7, שבע: 7, שמונה: 8, תשעה: 9, תשע: 9, עשרה: 10, עשר: 10 };

export const norm = (s: string) =>
  s.normalize('NFKC').replace(/[\u0591-\u05C7]/g, '').replace(/[״“”"׳‘’`]/g, '"').replace(/'/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
const tokens = (s: string) => norm(s).replace(/[.,;:!?()]/g, ' ').split(' ').filter(Boolean);
const PREFIXES = ['ו', 'ה', 'ל', 'ב', 'מ', 'ש', 'כ', 'וה', 'ול', 'וב', 'מה', 'לה', 'בה', 'שה'];
function tokenEq(textTok: string, nameTok: string) {
  if (textTok === nameTok) return true;
  return PREFIXES.some((p) => textTok.startsWith(p) && textTok.slice(p.length) === nameTok && nameTok.length >= 2);
}
/** Whole-word (prefix tolerant) matches of names inside text. */
function findNames<T extends Named>(text: string, rows: T[]): T[] {
  const hits: { row: T; len: number; at: number }[] = [];
  for (const row of rows) {
    // Remove only enclosing quotes around this exact complete known name.
    // Apostrophes/quotes inside names remain significant and are never erased.
    const name=norm(row.name);let namedText=norm(text);
    for(const quote of ['"',"'"])namedText=namedText.split(quote+name+quote).join(name);
    const tt=tokens(namedText),nt = tokens(row.name);
    if (!nt.length) continue;
    for (let i = 0; i + nt.length <= tt.length; i++) if (nt.every((n, k) => tokenEq(tt[i + k], n))) { hits.push({ row, len: nt.length, at: i }); break; }
  }
  // a longer name covering a shorter one wins (e.g. "משה כהן" over "משה")
  const kept = hits.filter((h) => !hits.some((o) => o !== h && o.len > h.len && h.at >= o.at && h.at < o.at + o.len));
  return kept.map((h) => h.row);
}
const num = (s: string) => Number(s.replace(/,/g, ''));
const money = (t: string): number | undefined => {
  const m = t.match(/(?:^|[\s\-ב])(\d+(?:[.,]\d+)?)\s*(?:ש"ח|שח|שקלים|שקל|₪)/) ?? t.match(/₪\s*(\d+(?:\.\d+)?)/);
  return m ? num(m[1].replace(',', '.')) : undefined;
};
const intWord = (w: string): number | undefined => (/^\d+$/.test(w) ? Number(w) : WORD_NUM[w]);
const PHONE = /(\+?\d[\d\-\s]{5,18}\d)/;
const EMAIL = /[^\s@"]+@[^\s@"]+\.[^\s@"]+/;
const DATE = /(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/;
function parseDate(t: string, now: number): number | undefined {
  const m = t.match(DATE);
  if (!m) return undefined;
  const d = Number(m[1]), mo = Number(m[2]);
  let y = m[3] ? Number(m[3]) : new Date(israelDayAnchor(now)).getUTCFullYear();
  if (y < 100) y += 2000;
  const ms = Date.UTC(y, mo - 1, d);
  const chk = new Date(ms);
  return chk.getUTCFullYear() === y && chk.getUTCMonth() === mo - 1 && chk.getUTCDate() === d ? ms : undefined;
}
const businessDay = israelDayAnchor;
const fmtDate = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}`; };
const ils = (n: number) => `${n.toLocaleString('he-IL')} ש"ח`;

/** Name text after "בשם" or after the noun, up to the next field keyword. */
function extractNewName(t: string, noun: RegExp, nameMayContainSupplierWord = false): string | undefined {
  const stop = nameMayContainSupplierWord ? /\s+(?:טלפון|נייד|מייל|אימייל|דוא"ל|סוג|מחיר|עלות|אצל|קטגוריה|דרגה|סף|שמספרו|עם|בטלפון|במייל|בעל|\d)/ : /\s+(?:טלפון|נייד|מייל|אימייל|דוא"ל|סוג|מחיר|עלות|ספק|אצל|קטגוריה|דרגה|סף|שמספרו|עם|בטלפון|במייל|בעל|\d)/;
  let rest: string | undefined;
  const q = t.match(/בשם\s+"([^"]{2,100})"/) ?? t.match(/"([^"]{2,100})"/);
  if (q) return q[1].trim();
  const b = t.match(/בשם\s+(.+)/);
  if (b) rest = b[1];
  else {
    const n = t.match(new RegExp(`(?:${noun.source})\\s+(?:חדש\\s+|חדשה\\s+)?(.+)`));
    if (n) rest = n[1];
  }
  if (!rest) return undefined;
  const cut = rest.split(stop)[0].replace(/[,.;]+$/, '').trim();
  return cut.length >= 2 ? cut : undefined;
}
function newValue(t: string): string | undefined {
  const q = t.match(/"([^"]+)"/);
  if (q) return q[1].trim();
  const m = t.match(/(?:ל[-־]|להיות\s+|\bשם\s+(?:של\s+\S+(?:\s+\S+)?\s+)?ל(?=\S))\s*(.+)$/);
  return m ? m[1].replace(/[.,;]+$/, '').trim() : undefined;
}

class Interpreter {
  private out: AssistantAction[] = [];
  private lines: string[] = [];
  private pending: Pending[] = [];
  private typeAmbiguous = false;
  private refN = 0;
  private original = '';
  constructor(private readonly c: Catalog) {}

  /** norm() lowercases; a new name must keep the user's own letter case so the exact-evidence check against the original message still matches. */
  private casedName(name: string): string {
    const src = this.original.normalize('NFKC').replace(/[\u0591-\u05C7]/g, '').replace(/[״“”"׳‘’`]/g, '"').replace(/\s+/g, ' ');
    const i = src.toLowerCase().indexOf(name);
    return i >= 0 && src.slice(i, i + name.length).toLowerCase() === name ? src.slice(i, i + name.length) : name;
  }

  run(text: string): Out {
    this.original = text;
    this.typeAmbiguous = false;
    const clauses = norm(text).split(/\s*;\s*|\s+(?:ואז|ואחר כך|ובנוסף|וגם)\s+|\s+ו(?=(?:הוסף|תוסיף|צור|תיצור|פתח|תפתח|רשום|תרשום|שלם|עדכן|תעדכן|מחק|תמחק|סגור|תסגור))/).filter(Boolean);
    if (!clauses.length) return { status: 'clarification', reply: 'לא קיבלתי הודעה. מה תרצה שאציע?' };
    for (const clause of clauses) {
      const before = this.out.length;
      const r = this.clause(clause);
      if (isAsk(r) && this.typeAmbiguous) return { status: 'unsupported', reply: r.ask, refused: true };
      if (isAsk(r)) return { status: 'clarification', pending: text, reply: clauses.length > 1 ? `לא הצעתי כלום כי חסר פרט בבקשה "${clause}": ${r.ask}` : r.ask };
      if (this.out.length === before) return { status: 'unsupported', reply: clauses.length > 1 ? `לא הצעתי כלום, כי חלק מהבקשה לא נתמך בצ'אט: "${clause}". אפשר לשלוח כל בקשה בנפרד.` : this.unsupported(text) };
    }
    if (!this.out.length) return { status: 'unsupported', reply: this.unsupported(text) };
    return { status: 'recognized', actions: this.out, reply: `הכנתי הצעה, שום דבר עוד לא נשמר:\n${this.lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}\nלאישור או לביטול השתמש בכפתורי הבדיקה.` };
  }

  private unsupported(text: string) {
    if (/ערוך|עדכן|שנה/.test(norm(text)) && /הזמנה/.test(norm(text))) return 'עריכת הזמנה קיימת בצ\'אט עדיין לא נתמכת. אפשר לבטל, להפעיל או לסמן איסוף, או ליצור הזמנה חדשה.';
    return 'לא הצלחתי להבין איזו פעולה לבצע. אפשר לבקש: הוספה, עדכון או מחיקה של לקוח, ספק או מוצר; הזמנה או רכישה חדשה (עם כמות, מחיר, סטטוס); תשלום מלקוח או לספק; פירעון צ\'ק; סגירת עונה.';
  }

  private add(a: AssistantAction, line: string) { this.out.push(a); this.lines.push(line); }
  private newRef(prefix: string) { return `${prefix}${++this.refN}`; }

  private clause(t: string): Ask | void {
    const has = (r: RegExp) => r.test(t);
    const create = has(/הוסף|תוסיף|צור|תיצור|פתח|תפתח|רשום|תרשום|חדש|חדשה/);
    // Archive words inside a quoted or known record name are part of the name, never an intent.
    let nameFree = t.replace(/"[^"]*"|“[^”]*”/g, (m) => ' '.repeat(m.length));
    for (const nm of [...this.c.customers, ...this.c.suppliers, ...this.c.products].map((r) => norm(r.name)).filter((x) => x.length > 1).sort((u, v) => v.length - u.length)) nameFree = nameFree.split(nm).join(' '.repeat(nm.length));
    // text after "בשם" up to the next field keyword is a name span too
    if (has(/(?<![\p{L}])[ו]?(?:הוסף|תוסיף|צור|תיצור|פתח|תפתח|רשום|תרשום)(?![\p{L}])/u) && !has(/מחק|תמחק|הסר|תסיר/)) nameFree = nameFree.replace(/בשם\s+\S.*?(?=\s+(?:טלפון|נייד|מייל|אימייל|סוג|מחיר|עלות|אצל|קטגוריה|דרגה|סף|בטלפון|במייל)(?=\s|$)|$)/u, (m) => ' '.repeat(m.length));
    const archiveWord = /(?<![\p{L}])[שוכלבמה]{0,2}(?:ת?ארכב|ארכיון)(?![\p{L}])/u.test(nameFree);
    const remove = (has(/מחק|תמחק|הסר|תסיר/) || archiveWord) && !has(/שחזר|תשחזר|החזר מ|תחזיר מ/);
    // The chat has no separate archive action: remove archives only when history exists and otherwise deletes for good, so an archive request never becomes a delete proposal.
    if (remove && archiveWord) { this.typeAmbiguous = true; return { ask: 'אין בצ\'אט פעולת ארכוב נפרדת. מחיקה מעבירה לארכיון רק כשיש היסטוריה, ואחרת מוחקת לצמיתות. אם התכוונת למחוק כתוב "מחק" ואראה מה יקרה בפועל.' }; }
    const restore = has(/שחזר|תשחזר|החזר מהארכיון|תחזיר מהארכיון/);
    const update = has(/עדכן|תעדכן|שנה|תשנה|תקן|תתקן/);
    if (has(/סגור|תסגור|סגירת/) && has(/עונה/)) return this.close(t);
    if (has(/פרוע|תפרע|פירעון|נפרע|פרעתי|מומש|ממש/) && has(/צ'?ק|שיק/) && !has(/קיבלתי|שילם|שילמה|שילמתי|שלמתי|שולם/)) return this.redeem(t);
    if (has(/ביטל|בטל|תבטל|בטלי/) && has(/הזמנה/)) return this.orderState(t, 'order.cancel');
    if (has(/הפעל|תפעיל|אשר|תאשר/) && has(/הזמנה/)) return this.orderState(t, 'order.activate');
    if (has(/נאסף|נלקח|איסוף|אספ/) && has(/הזמנה/)) return this.orderState(t, 'order.pickup');
    if (has(/הפעל|תפעיל|אשר|תאשר/) && has(/רכישה/)) return this.purchaseState(t, 'purchase.activate');
    if (has(/רכישה/) && remove) return this.purchaseState(t, 'purchase.remove');
    if (has(/שילם|שילמה|שולם|תשלום|קיבלתי|שילמתי|שלמתי|שלם|תרשום תשלום|גבה|גביתי/) && !has(/מחיר/)) return this.payment(t);
    if (has(/הזמנה|הזמין|מכירה|מכרתי|תמכור/) && !update && !remove) return this.order(t);
    if (has(/רכישה|קניתי|קנינו|תקנה/) && !update) return this.purchase(t);
    const TYPE_WORD = { customer: /(?<![\p{L}])[ולבכמהש]{0,2}לקוח(?:ות)?(?![\p{L}])/u, supplier: /(?<![\p{L}])[ולבכמהש]{0,2}ספק(?:ים)?(?![\p{L}])/u, product: /(?<![\p{L}])[ולבכמהש]{0,2}(?:מוצר(?:ים)?|סחורה)(?![\p{L}])/u } as const;
    const typesIn = (x: string) => (['customer', 'supplier', 'product'] as const).map((n) => ({ n, i: x.search(TYPE_WORD[n]) })).filter((y) => y.i >= 0).sort((p, q) => p.i - q.i);
    // Mask names (quoted text and every known record name) so a type word inside a name never chooses the type.
    let masked = t.replace(/"[^"]*"|“[^”]*”/g, (m) => ' '.repeat(m.length));
    for (const nm of [...this.c.customers, ...this.c.suppliers, ...this.c.products].map((r) => norm(r.name)).filter((x) => x.length > 1).sort((u, v) => v.length - u.length)) masked = masked.split(nm).join(' '.repeat(nm.length));
    // The type is stated before any field marker (name, supplier link); words after a marker belong to a name or a link.
    const marker = masked.search(/\s(?:בשם|אצל|מאת|מהספק|עבור)(?=\s|$)/);
    const lead = typesIn(marker >= 0 ? masked.slice(0, marker) : masked);
    const allTypes = typesIn(masked);
    if ((lead.length > 1 || (!lead.length && allTypes.length > 1)) && (create || update || remove || restore)) { this.typeAmbiguous = true; return { ask: 'לא ברור לאיזה סוג רשומה הכוונה (לקוח, ספק או מוצר). כתוב את הסוג ואת השם במרכאות, או אחרי המילה "בשם".' }; }
    const noun = (lead[0] ?? allTypes[0])?.n;
    if (restore) return this.entityState(t, 'restore', noun);
    if (remove) return this.entityState(t, 'remove', noun);
    if (update && !(create && noun && !this.known(t, noun))) return this.entityUpdate(t, noun);
    if (create && noun) return this.entityCreate(t, noun);
    if (noun && !update) {
      // "לקוח חדש X" without explicit verb
      if (has(/חדש|חדשה|בשם/)) return this.entityCreate(t, noun);
    }
  }

  private known(t: string, noun: string) {
    const rows = noun === 'customer' ? this.c.customers : noun === 'supplier' ? this.c.suppliers : this.c.products;
    return findNames(t, rows).length > 0;
  }

  // ---------- resolution ----------
  private pick<T extends Named & { archived?: boolean }>(t: string, rows: T[], label: string, opts: { includeArchived?: boolean; onlyArchived?: boolean } = {}): T | Pending | Ask {
    const pool = rows.filter((r) => (opts.onlyArchived ? r.archived : opts.includeArchived ? true : !r.archived));
    const hits = findNames(t, pool);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return { ask: `מצאתי כמה ${label} שמתאימים: ${hits.slice(0, 5).map((h) => `"${h.name}"`).join(', ')}. למי התכוונת?` };
    const p = this.pending.filter((x) => (label === 'לקוחות' ? x.kind === 'customer' : label === 'ספקים' ? x.kind === 'supplier' : false) && findNames(t, [{ id: 0, name: x.name }]).length);
    if (p.length === 1) return p[0];
    if (!opts.includeArchived && !opts.onlyArchived && findNames(t, rows.filter((r) => r.archived)).length) return { ask: `מצאתי ${label === 'לקוחות' ? 'לקוח' : label === 'ספקים' ? 'ספק' : 'מוצר'} בשם הזה בארכיון בלבד. לשחזר אותו?` };
    return { ask: `לא מצאתי ${label === 'לקוחות' ? 'לקוח' : label === 'ספקים' ? 'ספק' : 'מוצר'} שמתאים להודעה. מה השם המדויק?` };
  }
  private idOf(v: Named | Pending): number | { $ref: string } { return 'ref' in v ? { $ref: v.ref } : v.id; }
  private nameOf = (v: Named | Pending) => v.name;
  private needSeason(): Ask | undefined {
    return this.c.seasonId === undefined ? { ask: 'באיזו עונה לבצע? פתח את העונה במסך או כתוב את שמה.' } : undefined;
  }

  // ---------- customers / suppliers / products ----------
  private entityCreate(t: string, noun: string): Ask | void {
    if (noun === 'product') return this.productCreate(t);
    const nameRe = noun === 'customer' ? /לקוח/ : /ספק/;
    const rawName = extractNewName(t, nameRe, noun === 'supplier');
    const name = rawName && this.casedName(rawName);
    if (!name) return { ask: `מה שם ה${noun === 'customer' ? 'לקוח' : 'ספק'} החדש?` };
    if (name.length > 100) return { ask: 'השם ארוך מדי. מה השם המדויק?' };
    const rows = noun === 'customer' ? this.c.customers : this.c.suppliers;
    if (rows.some((r) => norm(r.name) === norm(name))) return { ask: `כבר קיים אצלך ${noun === 'customer' ? 'לקוח' : 'ספק'} בשם "${name}"${rows.find((r) => norm(r.name) === norm(name))?.archived ? ' (בארכיון)' : ''}. להוסיף בכל זאת, או לעדכן את הקיים?` };
    const input: Record<string, unknown> = { name };
    const em = t.match(EMAIL); if (em) input.email = em[0];
    const textNoEmail = em ? t.replace(em[0], ' ') : t;
    const withoutName = textNoEmail.replace(name.toLowerCase(), ' ');
    const ph = withoutName.match(new RegExp(`(?:טלפון|נייד|בטלפון|פלאפון)\\s*:?\\s*${PHONE.source}`)) ?? withoutName.match(/(?<![\d/])(0\d[\d\-]{7,11}|\+972[\d\-]{8,11})(?![\d/])/);
    if (ph) input.phone = ph[1].trim();
    if (noun === 'customer') for (const [re, v] of CUSTOMER_TYPES) if (re.test(withoutName)) { input.type = v; break; }
    const ref = this.newRef(noun === 'customer' ? 'c' : 's');
    this.pending.push({ kind: noun as 'customer' | 'supplier', name, ref });
    this.add({ kind: `${noun}.create` as AssistantAction['kind'], input, ref }, `יצירת ${noun === 'customer' ? 'לקוח' : 'ספק'} "${name}"${input.phone ? `, טלפון ${input.phone}` : ''}${input.email ? `, מייל ${input.email}` : ''}`);
  }

  private productCreate(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const rawName = extractNewName(t, /מוצר|סחורה/);
    const name = rawName && this.casedName(rawName);
    if (!name) return { ask: 'מה שם המוצר החדש?' };
    if (this.c.products.some((p) => norm(p.name) === norm(name))) return { ask: `כבר קיים מוצר בשם "${name}". לעדכן אותו במקום?` };
    const rest = t.replace(name.toLowerCase(), ' ');
    const supText = (rest.match(/(?:אצל|מהספק|של הספק|ספק)\s+(.+)/) ?? [])[1] ?? rest;
    let sup: Named | Pending | Ask = this.pick(supText, this.c.suppliers, 'ספקים');
    if (isAsk(sup) && this.pending.length === 1 && /אצלו|שלו|לו\b/.test(t)) sup = this.pending[0];
    if (isAsk(sup)) return { ask: `לאיזה ספק לשייך את המוצר? ${sup.ask}` };
    const price = this.priceAfter(rest, /מחיר(?:\s+מכירה)?|מוכר/);
    if (price === undefined) return { ask: `מה מחיר המכירה של "${name}"?` };
    const input: Record<string, unknown> = { seasonId: this.c.seasonId, supplierId: this.idOf(sup), name, basePrice: price };
    const cost = this.priceAfter(rest, /עלות|קנייה|קניה/); if (cost !== undefined) input.purchaseCost = cost;
    const th = rest.match(/סף(?:\s+התראה)?\s+(?:של\s+)?(\d+)/); if (th) input.alertThreshold = Number(th[1]);
    const sp = rest.match(/קטגוריה\s+"?([^",]+?)"?(?:\s+(?:דרגה|מחיר|עלות|סף)|$|,)/); if (sp) input.species = sp[1].trim();
    const gr = rest.match(/דרגה\s+"?([^",]+?)"?(?:\s+(?:קטגוריה|מחיר|עלות|סף)|$|,)/); if (gr) input.grade = gr[1].trim();
    if (/לא עובר לעונה|לא יעבור לעונה/.test(t)) input.carryOver = false; else if (/עובר לעונה/.test(t)) input.carryOver = true;
    this.add({ kind: 'product.create', input }, `יצירת מוצר "${name}" אצל ${this.nameOf(sup)}, מחיר מכירה ${ils(price)} (${this.c.seasonName ?? 'העונה הנוכחית'})`);
  }
  private priceAfter(t: string, label: RegExp): number | undefined {
    const m = t.match(new RegExp(`(?:${label.source})\\s*(?:של|הוא|:|ל|ב)?[-\\s]*(\\d+(?:\\.\\d+)?)`));
    return m ? num(m[1]) : undefined;
  }

  private target(t: string, noun: string | undefined, o: { includeArchived?: boolean; onlyArchived?: boolean } = {}): { kind: 'customer' | 'supplier' | 'product'; row: Named } | Ask {
    const kinds = noun ? [noun] : ['customer', 'supplier', 'product'];
    const found: { kind: 'customer' | 'supplier' | 'product'; row: Named }[] = [];
    for (const k of kinds as ('customer' | 'supplier' | 'product')[]) {
      const rows = k === 'customer' ? this.c.customers : k === 'supplier' ? this.c.suppliers : this.c.products;
      const hits = findNames(t, rows.filter((r) => (o.onlyArchived ? r.archived : o.includeArchived ? true : !r.archived)));
      if (hits.length > 1) return { ask: `מצאתי כמה שמתאימים: ${hits.slice(0, 5).map((h) => `"${h.name}"`).join(', ')}. למי התכוונת?` };
      if (hits.length === 1) found.push({ kind: k, row: hits[0] });
    }
    if (found.length === 1) {
      if (found[0].kind === 'product' && this.needSeason()) return this.needSeason() as Ask;
      return found[0];
    }
    if (found.length > 1) return { ask: `השם מתאים ליותר מסוג אחד (${found.map((f) => ({ customer: 'לקוח', supplier: 'ספק', product: 'מוצר' })[f.kind]).join(', ')}). למה התכוונת?` };
    return { ask: 'לא מצאתי רשומה שמתאימה להודעה. על איזה לקוח, ספק או מוצר מדובר (שם מדויק)?' };
  }

  private entityState(t: string, op: 'remove' | 'restore', noun: string | undefined): Ask | void {
    const r = this.target(t, noun, op === 'restore' ? { onlyArchived: true } : {});
    if (isAsk(r)) return r;
    const label = { customer: 'לקוח', supplier: 'ספק', product: 'מוצר' }[r.kind];
    this.add({ kind: `${r.kind}.${op}` as AssistantAction['kind'], targetId: r.row.id }, `${op === 'remove' ? 'הסרת' : 'שחזור'} ${label} "${r.row.name}"`);
  }

  private entityUpdate(t: string, noun: string | undefined): Ask | void {
    const r = this.target(t, noun);
    if (isAsk(r)) return r;
    const input: Record<string, unknown> = {};
    const lab: string[] = [];
    const clearing = /(?:מחק|הסר|נקה)\s+את\s+ה?(?:טלפון|מייל|אימייל)/.test(t);
    const em = t.match(EMAIL);
    const rest = t.replace(r.row.name.toLowerCase(), ' ');
    if (/מייל|אימייל/.test(t)) { if (clearing) { input.email = null; lab.push('מחיקת מייל'); } else if (em) { input.email = em[0]; lab.push(`מייל ${em[0]}`); } else return { ask: 'מה כתובת המייל החדשה?' }; }
    if (/טלפון|נייד/.test(t) && r.kind !== 'product') {
      if (clearing) { input.phone = null; lab.push('מחיקת טלפון'); }
      else { const p = (em ? rest.replace(em[0], ' ') : rest).match(/(?<![\d/])(\+?\d[\d\-]{6,17}\d)(?![\d/])/); if (!p) return { ask: 'מה מספר הטלפון החדש?' }; input.phone = p[1]; lab.push(`טלפון ${p[1]}`); }
    }
    if (/\bשם\b/.test(t) && !/שם של הלקוח לא/.test(t)) { const v = newValue(t); if (!v) return { ask: 'מה השם החדש?' }; input.name = v; lab.push(`שם "${v}"`); }
    if (r.kind === 'customer') for (const [re, v] of CUSTOMER_TYPES) if (/סוג/.test(t) && re.test(rest)) { input.type = v; lab.push(`סוג ${v}`); break; }
    if (r.kind === 'product') {
      if (/עלות/.test(t)) { const v = this.priceAfter(rest, /עלות(?:\s+קנייה|\s+קניה)?/); if (v === undefined) return { ask: 'מה העלות החדשה?' }; input.purchaseCost = v; lab.push(`עלות קנייה ${ils(v)}`); }
      else if (/מחיר/.test(t)) { const v = this.priceAfter(rest, /מחיר(?:\s+מכירה)?/) ?? money(rest); if (v === undefined) return { ask: 'מה מחיר המכירה החדש?' }; input.basePrice = v; lab.push(`מחיר מכירה ${ils(v)}`); }
      if (/סף/.test(t)) { const v = rest.match(/סף(?:\s+התראה)?\s*(?:ל|של)?[-\s]*(\d+)/); if (!v) return { ask: 'מה סף ההתראה החדש (מספר קרטונים)?' }; input.alertThreshold = Number(v[1]); lab.push(`סף התראה ${v[1]}`); }
      if (/עובר לעונה/.test(t)) { input.carryOver = !/לא עובר/.test(t); lab.push(input.carryOver ? 'עובר לעונה הבאה' : 'לא עובר לעונה הבאה'); }
    }
    if (!Object.keys(input).length) return { ask: `מה לעדכן ב"${r.row.name}"? (שם, טלפון, מייל${r.kind === 'product' ? ', מחיר, עלות, סף התראה' : ''})` };
    this.add({ kind: `${r.kind}.update` as AssistantAction['kind'], targetId: r.row.id, input }, `עדכון ${({ customer: 'לקוח', supplier: 'ספק', product: 'מוצר' })[r.kind]} "${r.row.name}": ${lab.join(', ')}`);
  }

  // ---------- lines ----------
  private productLines(t: string): { clause: string; product: Named }[] | Ask {
    // Commas inside an enclosing quoted name are not line separators. A quote
    // within a word (e.g. ש"ח or ג'ורג') is punctuation, not an opening delimiter.
    const commaParts:string[]=[];let start=0,quote:string|null=null;
    for(let i=0;i<t.length;i++){
      const ch=t[i];
      if(quote){if(ch===quote&&(!t[i+1]||/[\s,;:!?()]/u.test(t[i+1])))quote=null;}
      else if((ch==='"'||ch==="'")&&(i===0||/[\s(:]/u.test(t[i-1])))quote=ch;
      else if(ch===','&&!(i>0&&/\d/.test(t[i-1])&&/\d/.test(t[i+1]??''))){commaParts.push(t.slice(start,i));start=i+1;}
    }
    if(quote)return {ask:'שם במירכאות לא הושלם. יש לשלוח את כל הבקשה מחדש.'};
    commaParts.push(t.slice(start));
    const raw=commaParts.flatMap(p=>p.split(/\s+ועוד\s+|\s+ו(?=\d)/)).map(p=>p.trim()).filter(Boolean);
    const continuation=(p:string)=>/^(?:\d+\s*(?:קרטונים|קרטון|ארגזים|ארגז)|\d+\s*(?:יחידות\s*|יח'?\s*)?(?:בקרטון|בארגז)|(?:מחיר\s+|במחיר\s+|ב-?)?\d+(?:[.,]\d+)?\s*(?:ש"ח|שח|שקל|שקלים|₪)\s*(?:ליחידה|לקרטון|לארגז)?)$/u.test(p);
    const live=this.c.products.filter(x=>!x.archived),parts:string[]=[];
    for(const part of raw){
      const hits=findNames(part,live);
      if(hits.length){
        if(parts.length&&hits.length===1){
          // A later product clause must also be fully consumed. Finding a known
          // name does not authorize silently dropping extra intent after it.
          const tail=part.replace(norm(hits[0].name),' ').replace(/(?:מוצר\s+בשם|עבור\s+מוצר|של\s+מוצר)/g,' ')
            .replace(/(?:מחיר\s+|במחיר\s+|ב-?)?\d+(?:[.,]\d+)?\s*(?:ש"ח|שח|שקל|שקלים|₪)\s*(?:ליחידה|לקרטון|לארגז)?/g,' ')
            .replace(/\d+\s*(?:יחידות\s*|יח'?\s*)?(?:בקרטון|בארגז)/g,' ')
            .replace(/\d+\s*(?:קרטונים|קרטון|ארגזים|ארגז)?/g,' ');
          if(!/^[\s"']*$/.test(tail))return {ask:'שורת מוצר כוללת חלק שלא זוהה. לא הוכנה אף פעולה. יש לשלוח מחדש את כל הבקשה.'};
        }
        parts.push(part);continue;
      }
      if(parts.length&&continuation(part)){parts[parts.length-1]+=' '+part;continue;}
      return {ask:'חלק מהבקשה אינו שורת מוצר, כמות או מחיר מזוהים. לא הוכנה אף פעולה. יש לנסח מחדש את כל הפעולות יחד.'};
    }
    const res: { clause: string; product: Named }[] = [];
    for (const p of parts) {
      const hits = findNames(p, this.c.products.filter((x) => !x.archived));
      if (hits.length > 1) return { ask: `בשורה "${p}" מצאתי כמה מוצרים: ${hits.map((h) => `"${h.name}"`).join(', ')}. איזה מהם?` };
      if (hits.length === 1) res.push({ clause: p, product: hits[0] });
    }
    const dup = res.find((r, i) => res.findIndex((x) => x.product.id === r.product.id) !== i);
    if (dup) return { ask: `המוצר "${dup.product.name}" מופיע פעמיים. מה הכמות הכוללת?` };
    return res;
  }
  private qty(p: string, nameWords: string): number | undefined {
    const cleaned = p.replace(/(\d+(?:\.\d+)?)\s*(?:ש"ח|שח|שקל|שקלים|₪)/g, ' ').replace(/(\d+)\s*(?:יחידות\s*|יח'?\s*)?(?:בקרטון|בארגז)/g, ' ').replace(nameWords, ' ');
    const m = cleaned.match(/(\d+)\s*(?:קרטונים|קרטון|ארגזים|ארגז|יח'?|יחידות)?/);
    if (m) return Number(m[1]);
    for (const w of cleaned.split(' ')) { const v = intWord(w); if (v) return v; }
  }

  private order(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const cust = this.pick(t.replace(/(?:^|\s)(?:מכרתי|תמכור)\s/, ' '), this.c.customers, 'לקוחות');
    if (isAsk(cust)) return { ask: `לאיזה לקוח ההזמנה? ${cust.ask}` };
    if (/אשראי/.test(t) && !/בהקפה|על חשבון|בחוב|חוב/.test(t)) return {ask:'התכוונת להקפה או לתשלום בכרטיס אשראי? תשלום בכרטיס נרשם בנפרד מהמכירה.'};
    const mode = /בהקפה|על חשבון|בחוב/.test(t) ? 'on_credit' : /במקום|מיידית|מידית|מכרתי|נמכר|שולם במקום/.test(t) ? 'on_spot' : /הזמנה מראש|הזמין מראש|הזמנה|הזמין/.test(t) ? 'pre_order' : undefined;
    if (!mode) return { ask: 'האם זו הזמנה מראש? יש לציין אם היא טיוטה או פעילה.' };
    let status: string | undefined;
    if (mode === 'pre_order') {
      status = /טיוטה/.test(t) ? 'draft' : /פעילה|פעיל|שמור והפעל|מאושרת|אשר/.test(t) ? 'active' : undefined;
      if (!status) return { ask: 'לשמור את ההזמנה כטיוטה (בלי שריון מלאי) או כהזמנה פעילה (משריינת מלאי)?' };
    }
    const lines = this.productLines(t);
    if (isAsk(lines)) return lines;
    if (!lines.length) return { ask: 'אילו מוצרים וכמה קרטונים להזמנה?' };
    const out: Record<string, unknown>[] = [];
    const desc: string[] = [];
    for (const l of lines) {
      const q = this.qty(l.clause, l.product.name.toLowerCase());
      if (!q) return { ask: `כמה קרטונים של "${l.product.name}"?` };
      if (q > 1000) return { ask: `הכמות ל"${l.product.name}" גדולה מהמותר (עד 1000 קרטונים). מה הכמות הנכונה?` };
      const price = money(l.clause) ?? (/(?:ב|במחיר)\s*(\d+(?:\.\d+)?)\b/.test(l.clause) ? num(l.clause.match(/(?:ב|במחיר)\s*(\d+(?:\.\d+)?)\b/)![1]) : undefined);
      const free = this.c.freeBoxes.filter((b) => b.productId === l.product.id);
      const sizes = [...new Set(free.map((b) => b.itemCount))];
      if (free.length < q) return { ask: `במלאי הפנוי של "${l.product.name}" יש ${free.length} קרטונים בלבד, ביקשת ${q}. מה הכמות הנכונה?` };
      const sz = l.clause.match(/(\d+)\s*(?:יחידות\s*|יח'?\s*)?(?:בקרטון|בארגז)/);
      let pool = free;
      if (sz) pool = free.filter((b) => b.itemCount === Number(sz[1]));
      else if (sizes.length > 1) return { ask: `ל"${l.product.name}" יש קרטונים בכמה גדלים במלאי (${sizes.join(', ')} יחידות בקרטון). מאיזה גודל?` };
      if (pool.length < q) return { ask: `אין מספיק קרטונים פנויים של "${l.product.name}" בגודל שציינת (יש ${pool.length}). מה לעשות?` };
      const picked = pool.slice(0, q);
      const o: Record<string, unknown> = { boxIds: picked.map((b) => b.id) };
      let d = `${q} קרטונים ${l.product.name}`;
      if (price !== undefined) {
        const unit = /ליחידה|ל?יח'?\b/.test(l.clause), box = /לקרטון|לארגז/.test(l.clause);
        if (unit === box) return { ask: `המחיר ${ils(price)} ל"${l.product.name}" הוא לקרטון או ליחידה?` };
        o[box ? 'overrideBoxPrice' : 'overridePrice'] = price;
        o.priceBasis = box ? 'box' : 'unit';
        d += ` ב-${ils(price)} ${box ? 'לקרטון' : 'ליחידה'}`;
      } else d += ' (במחיר המוצר)';
      for (const id of o.boxIds as number[]) out.push({ boxId: id, ...(o.overrideBoxPrice !== undefined ? { overrideBoxPrice: o.overrideBoxPrice } : {}), ...(o.overridePrice !== undefined ? { overridePrice: o.overridePrice } : {}) });
      desc.push(d);
    }
    const input: Record<string, unknown> = { seasonId: this.c.seasonId, customerId: this.idOf(cust), mode, lines: out };
    if (status) input.status = status;
    this.add({ kind: mode==='pre_order'?'order.create':'sale.create', input }, `${{ on_spot: 'מכירה במקום', pre_order: `הזמנה מראש (${status === 'draft' ? 'טיוטה' : 'פעילה'})`, on_credit: 'מכירה בהקפה' }[mode]} ל${cust.name}: ${desc.join(', ')}`);
  }

  private purchase(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const sup = this.pick(t, this.c.suppliers, 'ספקים');
    if (isAsk(sup)) return { ask: `מאיזה ספק הרכישה? ${sup.ask}` };
    const consignment = /קונסיגנציה/.test(t);
    let pct: number | undefined;
    if (consignment) {
      const m = t.match(/(\d+(?:\.\d+)?)\s*%/) ?? t.match(/(\d+(?:\.\d+)?)\s*אחוז/);
      if (!m) return { ask: 'מה אחוז הקונסיגנציה?' };
      pct = num(m[1]); if (!(pct > 0 && pct <= 100)) return { ask: 'אחוז הקונסיגנציה חייב להיות בין 0 ל-100.' };
    }
    const status = /טיוטה/.test(t) ? 'draft' : /פעילה|פעיל|והפעל|מאושרת/.test(t) ? 'active' : undefined;
    if (!status) return { ask: 'לשמור את הרכישה כטיוטה או כרכישה פעילה?' };
    const lines = this.productLines(t);
    if (isAsk(lines)) return lines;
    if (!lines.length) return { ask: 'אילו מוצרים וכמה קרטונים ברכישה?' };
    const out: Record<string, unknown>[] = []; const desc: string[] = [];
    for (const l of lines) {
      const name = l.product.name.toLowerCase();
      const q = this.qty(l.clause.replace(/\d+\s*%/, ' '), name);
      if (!q) return { ask: `כמה קרטונים של "${l.product.name}"?` };
      const ipb = l.clause.match(/(\d+)\s*(?:יחידות\s*|יח'?\s*)?(?:בקרטון|בארגז)/);
      if (!ipb) return { ask: `כמה יחידות יש בקרטון של "${l.product.name}"?` };
      const o: Record<string, unknown> = { productId: l.product.id, boxCount: q, itemsPerBox: Number(ipb[1]) };
      let d = `${q} קרטונים ${l.product.name} (${ipb[1]} בקרטון)`;
      if (!consignment) {
        const price = money(l.clause);
        if (price === undefined) return { ask: `מה מחיר הקנייה של "${l.product.name}" ושל איזו יחידה: לקרטון או ליחידה?` };
        const unit = /ליחידה|ל?יח'?\b/.test(l.clause), box = /לקרטון|לארגז/.test(l.clause);
        if (unit === box) return { ask: `המחיר ${ils(price)} ל"${l.product.name}" הוא לקרטון או ליחידה?` };
        o[box ? 'boxPrice' : 'unitCost'] = price; d += ` ב-${ils(price)} ${box ? 'לקרטון' : 'ליחידה'}`;
      }
      out.push(o); desc.push(d);
    }
    const input: Record<string, unknown> = { seasonId: this.c.seasonId, supplierId: this.idOf(sup), type: consignment ? 'consignment' : 'regular', status, lines: out };
    if (pct !== undefined) input.consignmentPercent = pct;
    this.add({ kind: 'purchase.create', input }, `רכישה ${status === 'draft' ? '(טיוטה)' : '(פעילה)'} מ${sup.name}${consignment ? ` בקונסיגנציה ${pct}%` : ''}: ${desc.join(', ')}`);
  }

  // ---------- existing orders / purchases ----------
  private orderState(t: string, kind: 'order.cancel' | 'order.activate' | 'order.pickup'): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const allowed = (st: string, picked: boolean) => (kind === 'order.activate' ? st === 'draft' : kind === 'order.pickup' ? st === 'active' && !picked : st === 'draft' || st === 'active');
    const groups = new Map<string, typeof this.c.sales>();
    for (const r of this.c.sales) if (allowed(r.status, r.pickedUp)) groups.set(r.transactionId, [...(groups.get(r.transactionId) ?? []), r]);
    const list = [...groups.values()].map((g) => ({ id: Math.min(...g.map((x) => x.id)), customerId: g[0].customerId, rows: g.length }));
    const idm = t.match(/הזמנה\s*(?:מספר\s*|מס'?\s*|#)?\s*(\d+)/);
    let cands = list;
    if (idm) cands = list.filter((o) => o.id === Number(idm[1]));
    else {
      const cust = this.pick(t, this.c.customers, 'לקוחות', { includeArchived: true });
      if (isAsk(cust)) return { ask: `על איזו הזמנה מדובר? ציין מספר הזמנה או שם לקוח. ${cust.ask}` };
      if ('ref' in cust) return { ask: 'ההזמנה עוד לא קיימת. ציין מספר הזמנה קיימת.' };
      cands = list.filter((o) => o.customerId === cust.id);
    }
    const verb = { 'order.cancel': 'ביטול', 'order.activate': 'הפעלת', 'order.pickup': 'סימון איסוף של' }[kind];
    if (cands.length === 0) return { ask: 'לא מצאתי הזמנה מתאימה בעונה הזו במצב שמאפשר את הפעולה. ציין מספר הזמנה אחר.' };
    if (cands.length > 1) return { ask: `מצאתי כמה הזמנות מתאימות (מספרים ${cands.slice(0, 6).map((o) => o.id).join(', ')}). איזו מהן?` };
    this.add({ kind, targetId: cands[0].id }, `${verb} הזמנה מספר ${cands[0].id} (${this.c.customers.find((c) => c.id === cands[0].customerId)?.name ?? 'לקוח'}, ${cands[0].rows} שורות)`);
  }

  private purchaseState(t: string, kind: 'purchase.activate' | 'purchase.remove'): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const pool = this.c.purchases.filter((p) => (kind === 'purchase.activate' ? p.status === 'draft' : true));
    const idm = t.match(/רכישה\s*(?:מספר\s*|מס'?\s*|#)?\s*(\d+)/);
    let cands = pool;
    if (idm) cands = pool.filter((p) => p.id === Number(idm[1]));
    else {
      const sup = this.pick(t, this.c.suppliers, 'ספקים', { includeArchived: true });
      if (isAsk(sup)) return { ask: `איזו רכישה? ציין מספר רכישה או שם ספק. ${sup.ask}` };
      if ('ref' in sup) return { ask: 'הרכישה עוד לא קיימת. ציין מספר רכישה קיימת.' };
      cands = pool.filter((p) => p.supplierId === sup.id);
    }
    if (!cands.length) return { ask: 'לא מצאתי רכישה מתאימה בעונה הזו. ציין מספר רכישה.' };
    if (cands.length > 1) return { ask: `מצאתי כמה רכישות מתאימות (מספרים ${cands.slice(0, 6).map((p) => p.id).join(', ')}). איזו מהן?` };
    this.add({ kind, targetId: cands[0].id }, `${kind === 'purchase.activate' ? 'הפעלת' : 'הסרת'} רכישה מספר ${cands[0].id} מ${this.c.suppliers.find((x) => x.id === cands[0].supplierId)?.name ?? 'ספק'}`);
  }

  // ---------- payments / checks / season ----------
  private payment(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    const toSupplier = /לספק|שילמתי|שלמתי|שילמנו|שלם לספק|תשלום לספק/.test(t) && !/קיבלתי/.test(t);
    const rows = toSupplier ? this.c.suppliers : this.c.customers;
    const who = this.pick(t, rows, toSupplier ? 'ספקים' : 'לקוחות');
    if (isAsk(who)) return { ask: `${toSupplier ? 'לאיזה ספק' : 'מאיזה לקוח'} התשלום? ${who.ask}` };
    const amount = money(t);
    if (amount === undefined) return { ask: 'מה סכום התשלום (בשקלים)?' };
    if (!(amount > 0 && amount <= 10_000_000)) return { ask: 'הסכום חייב להיות חיובי ועד 10,000,000. מה הסכום הנכון?' };
    const mm = METHODS.find(([re]) => re.test(t.replace(/\d+[./]\d+[./]?\d*/g, ' ')));
    if (!mm) return { ask: 'באיזו שיטה שולם: מזומן, צ\'ק, העברה בנקאית, ביט או כרטיס אשראי?' };
    const input: Record<string, unknown> = { seasonId: this.c.seasonId, method: mm[1], amount, paidAt: businessDay(this.c.now), [toSupplier ? 'supplierId' : 'customerId']: this.idOf(who) };
    let when = 'היום';
    if (mm[1] === 'check') {
      const dm = t.match(/(?:לתאריך|פירעון|פרעון|לפרוע|ב-?|עד)\s*(\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?)/) ?? t.match(DATE);
      const due = dm ? parseDate(dm[1] ?? dm[0], this.c.now) : undefined;
      if (due === undefined) return { ask: 'באיזה תאריך הצ\'ק נפרע? (למשל 15/12/2026)' };
      if (due < (input.paidAt as number)) return { ask: 'תאריך הפירעון לא יכול להיות לפני תאריך התשלום (היום). מה התאריך הנכון?' };
      input.dueDate = due; when = `היום, פירעון ${fmtDate(due)}`;
    } else if (DATE.test(t)) {
      const d = parseDate(t, this.c.now);
      if (d === undefined) return { ask: 'התאריך לא תקין. מה התאריך הנכון?' };
      input.paidAt = d; when = fmtDate(d);
    }
    this.add({ kind: toSupplier ? 'payment.supplier' : 'payment.customer', input }, `${toSupplier ? 'תשלום לספק' : 'תשלום מהלקוח'} ${who.name}: ${ils(amount)} ב${mm[2]}, תאריך ${when}`);
  }

  private redeem(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    let cands = this.c.checks;
    const idm = t.match(/(?:צ'?ק|שיק)\s*(?:מספר\s*|מס'?\s*|#)\s*(\d+)/);
    if (idm) cands = cands.filter((c) => c.id === Number(idm[1]));
    else {
      const names: Named[] = [...this.c.customers.map((c) => ({ ...c, id: c.id + 0 })), ...this.c.suppliers];
      const cust = findNames(t, this.c.customers), sup = findNames(t, this.c.suppliers);
      if (cust.length + sup.length > 1) return { ask: `מצאתי כמה שמות בהודעה (${[...cust, ...sup].map((x) => `"${x.name}"`).join(', ')}). של מי הצ'ק?` };
      if (cust.length + sup.length === 1 && names.length) cands = cands.filter((c) => (cust[0] ? c.customerId === cust[0].id : c.supplierId === sup[0].id));
      else return { ask: 'איזה צ\'ק נפרע? ציין שם לקוח או ספק (ואם צריך סכום או מספר צ\'ק).' };
      const amt = money(t); if (amt !== undefined) cands = cands.filter((c) => c.amount === amt);
      const dm = t.match(DATE); if (dm) { const d = parseDate(t, this.c.now); cands = cands.filter((c) => c.dueDate === d); }
    }
    if (!cands.length) return { ask: 'לא מצאתי צ\'ק לא נפרע שמתאים, בעונה הזו. אפשר לציין שם, סכום או מספר צ\'ק אחר?' };
    if (cands.length > 1) return { ask: `מצאתי כמה צ'קים שמתאימים: ${cands.slice(0, 5).map((c) => `מספר ${c.id} (${ils(c.amount)}${c.dueDate ? `, פירעון ${fmtDate(c.dueDate)}` : ''})`).join('; ')}. איזה מהם?` };
    const c = cands[0];
    const who = c.customerId ? this.c.customers.find((x) => x.id === c.customerId)?.name : this.c.suppliers.find((x) => x.id === c.supplierId)?.name;
    this.add({ kind: 'check.redeem', targetId: c.id }, `פירעון צ'ק מספר ${c.id} (${who ?? ''}, ${ils(c.amount)})`);
  }

  private close(t: string): Ask | void {
    const s = this.needSeason(); if (s) return s;
    if (this.out.length) return { ask: 'סגירת עונה חייבת להיות בבקשה נפרדת.' };
    const ids = this.c.closeBoxes;
    if (!ids.length) return { ask: 'אין קרטונים פתוחים לסגירה בעונה הזו (כולם נמכרו, כולל טיוטות, או נסגרו). אפשר לבדוק במסך הסגירה.' };
    // Same input as POST /closing (ApproveClosingInput). Keep/spoil/discard is decided per box by the app's own rules
    // (consignment = discard, carry-over product = keep, otherwise spoil); the user approves the box list.
    this.add({ kind: 'season.close', input: { seasonId: this.c.seasonId, boxIds: ids } }, `סגירת העונה "${this.c.seasonName}": ${ids.length} קרטונים פתוחים (מספרים ${ids.slice(0, 15).join(', ')}${ids.length > 15 ? ' ועוד' : ''}). מה קורה לכל קרטון נקבע לפי כללי האפליקציה (קונסיגנציה מושלכת, מוצר שעובר לעונה נשמר, אחר מסומן כקלקול) והבדיקה תציג זאת. אי אפשר לבטל אחרי האישור.`);
  }
}

export class AssistantActionParser {
  constructor(private readonly ds: DataSource) {}

  async interpret(text: string, currentSeasonId: number | undefined, ownerId: number, conversationId: number, previousActions?: AssistantAction[], pendingText?: string): Promise<Out> {
    void conversationId;
    if (!Number.isSafeInteger(ownerId) || ownerId <= 0) return { reply: 'לא ניתן לזהות את המשתמש.' };
    const body = (text ?? '').trim();
    if (!body) return { status: 'clarification', reply: 'לא קיבלתי הודעה. מה תרצה שאציע?' };
    if (body.length > 2000) return { reply: 'ההודעה ארוכה מדי. אפשר לפצל לכמה בקשות?' };
    const catalog = await this.load(currentSeasonId, ownerId);
    if (previousActions?.length) {
      const f = followUp(body, previousActions, catalog);
      if (f) return f;
    }
    if (pendingText) {
      // A new, self-contained request must not be glued onto an earlier question's text: a complete proposal, an explicit refusal, or a message that starts with its own action verb is parsed alone. Any other text is the answer to the pending question.
      const alone = new Interpreter(catalog).run(body);
      const startsWithVerb = /^(?:הוסף|תוסיף|צור|תיצור|עדכן|תעדכן|מחק|תמחק|הסר|תסיר|שחזר|תשחזר|ארכב|תארכב|העבר|בטל|תבטל)(?![\p{L}])/u.test(norm(body));
      if (alone.status === 'recognized' || alone.refused || (alone.status === 'clarification' && startsWithVerb)) { const { refused: _r, ...rest } = alone; void _r; return rest; }
    }
    const out = new Interpreter(catalog).run(pendingText ? `${pendingText.trim()} ${body}` : body);
    const { refused: _x, ...rest } = out; void _x;
    return rest;
  }

  async interpretFollowUp(text:string,currentSeasonId:number|undefined,ownerId:number,previousActions:AssistantAction[]):Promise<Out|null>{if(!previousActions.length)return null;return followUp(text,previousActions,await this.load(currentSeasonId,ownerId));}

  private async load(currentSeasonId: number | undefined, userId: number): Promise<Catalog> {
    const ds = this.ds;
    const season = currentSeasonId ? await ds.getRepository(SeasonEntity).findOne({ where: { id: currentSeasonId, userId } }) : null;
    const [customers, suppliers] = await Promise.all([
      ds.getRepository(CustomerEntity).find({ where: { userId } }),
      ds.getRepository(SupplierEntity).find({ where: { userId } }),
    ]);
    const c: Catalog = {
      seasonId: season?.id, seasonName: season?.name, categoryId: season?.categoryId,
      customers: customers.map((x) => ({ id: x.id, name: x.name, archived: !!x.archivedAt })),
      suppliers: suppliers.map((x) => ({ id: x.id, name: x.name, archived: !!x.archivedAt })),
      products: [], sales: [], purchases: [], freeBoxes: [], closeBoxes: [], checks: [], now: Date.now(),
    };
    if (!season) return c;
    const [products, sales, purchases, payments, boxes] = await Promise.all([
      ds.getRepository(ProductEntity).find({ where: { userId, categoryId: season.categoryId } }),
      ds.getRepository(SaleEntity).find({ where: { userId, seasonId: season.id } }),
      ds.getRepository(PurchaseEntity).find({ where: { userId, seasonId: season.id } }),
      ds.getRepository(PaymentEntity).find({ where: { userId, seasonId: season.id } }),
      ds.getRepository(BoxEntity).find({ where: { userId, seasonId: season.id } }),
    ]);
    const held = new Set(sales.filter((x) => x.status !== 'draft').map((x) => x.boxId));
    const anySale = new Set(sales.map((x) => x.boxId));
    c.closeBoxes = boxes.filter((b) => !b.closedAs && !anySale.has(b.id)).sort((a, b) => a.id - b.id).map((b) => b.id);
    c.freeBoxes = boxes.filter((b) => !b.closedAs && !held.has(b.id)).sort((a, b) => a.id - b.id).map((b) => ({ id: b.id, productId: b.productId, itemCount: b.itemCount }));
    c.products = products.map((x) => ({ id: x.id, name: x.name, archived: !!x.archivedAt, supplierId: x.supplierId }));
    c.sales = sales.map((x) => ({ id: x.id, transactionId: x.transactionId, customerId: x.customerId, status: x.status, pickedUp: x.pickedUp, quantity: x.quantity }));
    c.purchases = purchases.map((x) => ({ id: x.id, supplierId: x.supplierId, status: x.status }));
    c.checks = payments.filter((p) => p.method === 'check' && !p.redeemedAt).map((p) => ({ id: p.id, customerId: p.customerId, supplierId: p.supplierId, amount: p.amount, dueDate: p.dueDate }));
    return c;
  }

}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const SUMMARY: Partial<Record<AssistantAction['kind'], string>> = { 'customer.create': 'יצירת לקוח', 'supplier.create': 'יצירת ספק', 'product.create': 'יצירת מוצר', 'order.create': 'הזמנה', 'purchase.create': 'רכישה', 'payment.customer': 'תשלום מלקוח', 'payment.supplier': 'תשלום לספק' };
function summarize(a: AssistantAction[]) {
  return a.map((x, i) => `${i + 1}. ${SUMMARY[x.kind] ?? x.kind}${x.targetId ? ` (מס' ${x.targetId})` : ''}${x.input ? ': ' + Object.entries(x.input).filter(([k]) => k !== 'lines' && k !== 'seasonId').map(([k, v]) => `${k}=${typeof v === 'object' && v ? JSON.stringify(v) : v}`).join(', ') : ''}${Array.isArray(x.input?.lines) ? `, ${(x.input!.lines as unknown[]).length} שורות` : ''}`).join('\n');
}

/**
 * Follow-up on the proposal currently under review. Merges ONLY fields the user states explicitly,
 * keeps everything else, asks when the target is ambiguous, and never confirms or saves.
 * Returns null when the text is not a follow-up (so it is interpreted as a new request).
 */
function followUp(text: string, prev: AssistantAction[], c: Catalog): Out | null {
  const t = norm(text);
  // New explicit operations must not be mistaken for a field correction to
  // the previous review (for example a new supplier with an email address).
  if(/(?:^|\s)(?:הוסף|תוסיף|צור|תיצור|פתח|תפתח|רשום|תרשום|שלם|מחק|תמחק|סגור|תסגור|קיבלתי|שילמתי|שילם|מכרתי)(?:\s|$)/.test(t)||/(?:עדכן|ערוך|תעדכן)\s+(?:את\s+)?(?:ה?לקוח|ה?ספק|ה?מוצר)\s/.test(t))return null;
  // Never let a short correction consume only one clause of a larger request.
  if(/[;\n]|\s(?:ואז|ואחר כך|ובנוסף|וגם)\s|\sו(?=(?:הוסף|תוסיף|צור|תיצור|פתח|תפתח|רשום|תרשום|שלם|עדכן|תעדכן|מחק|תמחק|סגור|תסגור))/.test(t))return null;
  if (/^(?:כן|אשר|מאשר|אישור|שמור|בצע|סבבה|אוקי|אוקיי|ok|yes)[.! ]*$/.test(t) || /^(?:אשר|שמור|בצע)\s+(?:את\s+)?(?:זה|ההצעה)[.! ]*$/.test(t))
    return { status: 'unchanged', actions: prev, reply: 'אישור בכתיבה לא שומר כלום. כדי לשמור לחץ על כפתור האישור בבדיקה, ועד אז ההצעה ללא שינוי.' };
  if (/^(?:בטל|ביטול|עזוב|לא|תבטל|עזוב את זה)[.! ]*$/.test(t)) return { status: 'cancelled', actions: [], reply: 'ביטלתי את ההצעה. לא נשמר דבר.' };
  const next = clone(prev);
  const changes: string[] = [];
  const unitless = money(t);
  const hasPay = (a: AssistantAction) => a.kind === 'payment.customer' || a.kind === 'payment.supplier';
  const newer = (r: RegExp) => { const m = t.match(r); return m ? m[1] : undefined; };
  // the target action: the one whose entity is named, else the only candidate
  const pickTarget = (pred: (a: AssistantAction) => boolean, what: string): AssistantAction | Ask | null => {
    const cands = next.filter(pred);
    if (!cands.length) return null;
    if (cands.length === 1) return cands[0];
    const byName = cands.filter((a) => {
      const i = a.input ?? {};
      const names = [...c.customers.filter((x) => x.id === i.customerId), ...c.suppliers.filter((x) => x.id === i.supplierId), ...c.products.filter((x) => x.id === a.targetId)];
      return names.length > 0 && findNames(t, names).length > 0;
    });
    if (byName.length === 1) return byName[0];
    return { ask: `יש כמה פעולות בהצעה שאפשר לשנות בהן את ${what}. באיזו מהן (כתוב שם הלקוח או הספק)?` };
  };
  const tryApply = (target: AssistantAction | Ask | null, fn: (a: AssistantAction) => string | Ask | void): Ask | void => {
    if (!target) return;
    if (isAsk(target)) return target;
    const r = fn(target);
    if (isAsk(r)) return r;
    if (r) changes.push(r);
  };
  let ask: Ask | void;
  if (/סכום|שקל|ש"ח|₪/.test(t) && next.some(hasPay)) {
    const v = unitless ?? (newer(/(?:סכום|ל-?)\s*(\d+(?:\.\d+)?)/) ? num(newer(/(?:סכום|ל-?)\s*(\d+(?:\.\d+)?)/)!) : undefined);
    if (v === undefined) return { status: 'clarification', actions: prev, reply: 'מה הסכום החדש?' };
    if (!(v > 0 && v <= 10_000_000)) return { status: 'clarification', actions: prev, reply: 'הסכום חייב להיות חיובי ועד 10,000,000.' };
    ask = tryApply(pickTarget(hasPay, 'הסכום'), (a) => { a.input = { ...a.input, amount: v }; return `סכום ${ils(v)}`; });
  }
  const mm = METHODS.find(([re]) => re.test(t));
  if (!ask && mm && next.some(hasPay) && /שיטה|באמצעות|[בל](?:מזומן|צ'?ק|שיק|ביט|העברה|אשראי)|מזומן|ביט|אשראי|העברה/.test(t)) {
    ask = tryApply(pickTarget(hasPay, 'שיטת התשלום'), (a) => {
      const i = { ...a.input, method: mm[1] } as Record<string, unknown>;
      if (mm[1] !== 'check') delete i.dueDate;
      else { const d = parseDate(t, c.now); if (d === undefined) return { ask: 'באיזה תאריך הצ\'ק נפרע?' }; i.dueDate = d; }
      a.input = i; return `שיטה ${mm[2]}`;
    });
  }
  if (!ask && /טיוטה|פעילה|פעיל/.test(t) && next.some((a) => a.kind === 'order.create' || a.kind === 'purchase.create')) {
    const st = /טיוטה/.test(t) ? 'draft' : 'active';
    ask = tryApply(pickTarget((a) => (a.kind === 'order.create' && a.input?.mode === 'pre_order') || a.kind === 'purchase.create', 'הסטטוס'), (a) => { a.input = { ...a.input, status: st }; return st === 'draft' ? 'סטטוס טיוטה' : 'סטטוס פעיל'; });
  }
  if (!ask && /(?:טלפון|נייד)/.test(t)) {
    const p = t.match(/(?<![\d/])(\+?\d[\d\-]{6,17}\d)(?![\d/])/);
    if (!p) return { status: 'clarification', actions: prev, reply: 'מה מספר הטלפון?' };
    ask = tryApply(pickTarget((a) => /^(customer|supplier)\.(create|update)$/.test(a.kind), 'הטלפון'), (a) => { a.input = { ...a.input, phone: p[1] }; return `טלפון ${p[1]}`; });
  }
  if (!ask && EMAIL.test(t)) {
    const e = t.match(EMAIL)![0];
    ask = tryApply(pickTarget((a) => /^(customer|supplier)\.(create|update)$/.test(a.kind), 'המייל'), (a) => { a.input = { ...a.input, email: e }; return `מייל ${e}`; });
  }
  if (!ask && /מחיר מכירה|מחיר/.test(t) && next.some((a) => a.kind === 'product.create' || a.kind === 'product.update')) {
    const v = new Interpreter(c)['priceAfter'](t, /מחיר(?:\s+מכירה)?/) ?? unitless;
    if (v === undefined) return { status: 'clarification', actions: prev, reply: 'מה המחיר החדש?' };
    ask = tryApply(pickTarget((a) => a.kind === 'product.create' || a.kind === 'product.update', 'המחיר'), (a) => { a.input = { ...a.input, basePrice: v }; return `מחיר מכירה ${ils(v)}`; });
  }
  // quantity of a named product line inside an order or purchase
  if (!ask && /קרטונ|ארגז/.test(t)) {
    if (next.some((a) => a.kind === 'order.create')) return { status: 'clarification', actions: prev, reply: 'שינוי כמות בהזמנה מצריך בחירה מחדש של קרטונים מהמלאי. כתוב את ההזמנה המלאה מחדש עם הכמות הרצויה.' };
    const lineActs = next.filter((a) => a.kind === 'purchase.create' && Array.isArray(a.input?.lines));
    if (lineActs.length) {
      const named = findNames(t, c.products);
      const q = t.match(/(\d+)\s*(?:קרטונים|קרטון|ארגזים|ארגז)/);
      if (!q) return { status: 'clarification', actions: prev, reply: 'כמה קרטונים?' };
      const hits: { a: AssistantAction; l: Record<string, unknown> }[] = [];
      for (const a of lineActs) for (const l of a.input!.lines as Record<string, unknown>[]) if (named.some((n) => n.id === l.productId)) hits.push({ a, l });
      const all = lineActs.flatMap((a) => (a.input!.lines as Record<string, unknown>[]).map((l) => ({ a, l })));
      const sel = named.length ? hits : all.length === 1 ? all : [];
      if (sel.length !== 1) return { status: 'clarification', actions: prev, reply: named.length ? 'לא מצאתי בהצעה שורה שמתאימה למוצר שציינת, או שיש כמה כאלה. איזו שורה לשנות?' : 'יש כמה שורות בהצעה. באיזה מוצר לשנות את הכמות?' };
      const n = Number(q[1]);
      if (n < 1 || n > 1000) return { status: 'clarification', actions: prev, reply: 'הכמות חייבת להיות 1 עד 1000 קרטונים.' };
      sel[0].l[sel[0].a.kind === 'order.create' ? 'quantity' : 'boxCount'] = n; changes.push(`כמות ${n} קרטונים`);
    }
  }
  if (ask) return { status: 'clarification', actions: prev, reply: ask.ask };
  if (!changes.length) return null;
  if(!wholeLocalCorrection(t,prev,next,c))return {status:'clarification',actions:prev,reply:'לא הצעתי שינוי כי לא ניתן לאמת את כל בקשת התיקון. כתוב תיקון קצר ומדויק של שדה אחד, או שלח מחדש את הבקשה המלאה. לא נשמר דבר.'};
  return { status: 'recognized', actions: next, reply: `עדכנתי רק את מה שביקשת (${changes.join(', ')}), השאר נשאר כמו שהיה. עדיין לא נשמר דבר:\n${summarize(next)}\nלשמירה לחץ על כפתור האישור בבדיקה.` };
}
