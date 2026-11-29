import {ambiguousPaymentCustomerSpan} from './AssistantAction.payment-party-ambiguity';
import {sourceBoundParty,sourceBindWhy} from './AssistantAction.payment-party-source';
import {mutationVerbPattern} from './AssistantAction.consumption';
import {alignedLineEvidence} from './AssistantAction.line-evidence';
import {literalEnumValue} from './AssistantAction.enum-evidence';
import {literalMask,affirmativeActionText} from './AssistantAction.literals';
import {paymentAmountCurrencyEvidence} from './AssistantAction.payment-currency';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
import {fullExplicitNames} from './AssistantAction.name-bounds';
import { DataSource, EntityManager, In, IsNull, Not } from 'typeorm';
import {
  GoodsType, OrderStatus, PaymentMethod, PurchaseStatus, SaleMode,
  approveClosingSchema, createPaymentSchema, createPurchaseSchema, createSaleSchema,
  createSupplierPaymentSchema, updateOrderSchema, updatePurchaseSchema,
} from '@seasonal-manager/shared-types';
import type { Schema } from 'joi';
import type { AssistantAction, AssistantActionKind } from './AssistantAction.contract';
import { parseActionCandidates, type ActionCandidate, type ActionCandidateField } from './AssistantAction.candidate';
import type { ActionChatContext, ServerActionCandidateResolver } from './AssistantAction.interpreter';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';

const KINDS: readonly AssistantActionKind[] = ['sale.create','order.create', 'order.update', 'order.cancel', 'order.activate', 'order.pickup', 'purchase.create', 'purchase.update', 'purchase.remove', 'purchase.activate', 'payment.customer', 'payment.supplier', 'check.redeem', 'season.close'];
const REFUND_TOKEN=/^[ולמבהכש]{0,2}(החזר|החזרה|החזרות|החזרים|החזרת|החזרתי|הוחזר|החזיר|זיכוי|זיכויים|זיכיתי|זיכה|refund|refunds|refunded|return|returns|returned|credit)$/i;
const paymentRefundToken=(text:string):boolean=>text.split(/[\s,.;:!?()"'\u05f3\u05f4]+/u).some(w=>REFUND_TOKEN.test(w));
const SEP=/[\s,.;:!?()"'\u05f3\u05f4]/u,HEB=/^[\u05d0-\u05ea]$/u;
type PartyOccurrence={prefix:string;role:'supplier'|'customer'|null;rolePrefix:string;glued:boolean};
/** Token-bounded occurrences of the party's own evidence in the bound clause. One attached Hebrew letter is read only as a prefix when the token before it ends at a separator. */
const partyOccurrences=(text:string,mask:string,evidence:string|undefined):PartyOccurrence[]=>{
  if(!evidence)return [];const out:PartyOccurrence[]=[];
  // Token before position `to` (separators skipped); null when it lies inside a quoted literal, so a quoted role word never counts.
  const wordBefore=(to:number):{w:string;start:number}|null=>{let e=to;while(e>0&&SEP.test(text[e-1]))e--;let s=e;while(s>0&&!SEP.test(text[s-1]))s--;if(s===e)return {w:'',start:s};const bounded=(s===0||/\s/u.test(text[s-1]))&&(e>=text.length||/\s/u.test(text[e]));return bounded&&mask.slice(s,e)===text.slice(s,e)?{w:text.slice(s,e),start:s}:null;};
  for(let at=text.indexOf(evidence);at>=0;at=text.indexOf(evidence,at+1)){
    const end=at+evidence.length;if(end<text.length&&!SEP.test(text[end]))continue;
    let prefix='',glued=false;if(at>0&&!SEP.test(text[at-1])){if(HEB.test(text[at-1])&&(at===1||SEP.test(text[at-2]))){prefix=text[at-1];glued=true;}else continue;}
    // A prefix letter glued to an opening quote (מ"X", ל'X', ל״X״) is still the direction letter.
    if(!prefix&&at>=2&&/["'\u05f3\u05f4]/u.test(text[at-1])&&HEB.test(text[at-2])&&(at===2||SEP.test(text[at-3])))prefix=text[at-2];
    let role:PartyOccurrence['role']=null,rolePrefix='';
    if(!prefix){let b=wordBefore(at);if(b&&b.w==='בשם')b=wordBefore(b.start);
      const m=b?(/^([ולמבהכש]{0,3})(ספק|לקוח)$/u.exec(b.w)??/^()(suppliers?|customers?)$/iu.exec(b.w)):null;
      if(m){role=/ספק|supplier/i.test(m[2])?'supplier':'customer';rolePrefix=m[1]??'';}}
    out.push({prefix,role,rolePrefix,glued});}
  return out;};
// Direction letters: the first letter after an optional ו (so מה, לה, מ, ל) before a supplier or customer; points the opposite way from the registered payment kind, so ask instead of guessing.
const oppositeDirection=(o:PartyOccurrence,supplier:boolean):boolean=>{const d=(o.role?o.rolePrefix:o.prefix).replace(/^ו/u,'').charAt(0);return supplier?d==='מ':d==='ל';};
/** True when a party role noun (customer/supplier, singular or plural, with the attached prefix letters the clause vocabulary accepts) directly follows an occurrence of the model's name in the text. Role nouns normally PRECEDE a name; one that follows may be the tail of a longer, unknown name, so an exact short row is not a safe binding. Closed form: no values leave this function. */
const ROLE_NOUNS = new Set(['לקוח', 'לקוחות', 'ספק', 'ספקים', 'customer', 'customers', 'supplier', 'suppliers']);
const ROLE_PREFIXES = ['ול', 'וב', 'ומ', 'וה', 'של', 'שה', 'ו', 'ב', 'ל', 'מ', 'כ', 'ש', 'ה'];
export const roleNounFollowsName = (text: string, evidence: string): boolean => {
  if (!evidence) return false;
  const hay = text.normalize('NFC').toLowerCase(), ev = evidence.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  for (let at = hay.indexOf(ev); at >= 0; at = hay.indexOf(ev, at + 1)) {
    const end = at + ev.length;
    if (at > 0 && /[\p{L}\p{N}]/u.test(hay[at - 1]) || end < hay.length && /[\p{L}\p{N}]/u.test(hay[end])) continue;
    const next = /^[\s,.;:!?"'\u05f3\u05f4]*([\p{L}]+)/u.exec(hay.slice(end))?.[1];
    if (!next) continue;
    if (ROLE_NOUNS.has(next) || ROLE_PREFIXES.some(p => next.startsWith(p) && ROLE_NOUNS.has(next.slice(p.length)))) return true;
  }
  return false;
};

/** Occurrence-bound closure. Every whole-word occurrence of the exact-matched name must be CLOSED by what the clause actually consumed at that position: end of text; the clause's single verb match starting right there (optionally ו-prefixed); an amount span starting there; a method/date span starting there (conservative: refused when the verb comes later, i.e. the span sits between name and verb); or a closed particle directly followed by such a span. A span counts only if its evidence occurs exactly once in the text (repeated identical field words: ambiguous attribution, ask) and no other field's evidence starts at the same place. Anything else is unresolved, so ask. Vocabulary membership elsewhere in the text never closes a name. Not a name-safety proof: a name whose own tail is the verb or a consumed field span is indistinguishable from grammar by text alone. */
const CLOSE_PARTICLES = new Set(['ב','ל','מ','של','עבור','על','בתאריך','בסך','בסכום','for','on','in','by','via','with']);
export const unclosedNameSpan = (text: string, name: string, kind: string, fields: { path: string; evidence: string }[]): boolean => {
  const n = (x: string) => x.normalize('NFC').toLowerCase();
  const hay = n(text), ev = n(name).trim().replace(/\s+/gu, ' ');
  if (!ev) return true;
  const verbs = [...hay.matchAll(mutationVerbPattern(kind, true))].map(m => m.index!);
  if (verbs.length !== 1) return true;
  const spans = fields.map(f => ({ path: f.path, e: n(f.evidence ?? '').trim() })).filter(f => f.e).map(f => {
    const at: number[] = []; for (let i = hay.indexOf(f.e); i >= 0; i = hay.indexOf(f.e, i + 1)) at.push(i); return { ...f, at };
  });
  const isLetter = (ch?: string) => !!ch && /[\p{L}\p{N}]/u.test(ch);
  // kind of closure starting exactly at index i ('verb' | 'amount' | 'field' | null)
  const closes = (i: number): 'verb' | 'amount' | 'field' | null => {
    for (const j of [i, i + 1]) {
      if (j === i + 1 && !/^[ושבלמכ]-?/u.test(hay.slice(i))) continue;
      const k = j === i + 1 && hay[i + 1] === '-' ? i + 2 : j;
      if (verbs.includes(k) && (k === i || (hay[i] === 'ו' && k === i + 1))) return 'verb';
      const hit = spans.filter(f => f.at.includes(k));
      if (hit.length === 1 && hit[0].at.length === 1) return /^\d/u.test(hit[0].e) && hit[0].path === 'amount' ? 'amount' : 'field';
      if (hit.length) return null;
    }
    return null;
  };
  const skip = /^[\s,.;:!?"'\u201d\u2019\u05f4\u05f3]*/u;
  for (let at = hay.indexOf(ev); at >= 0; at = hay.indexOf(ev, at + 1)) {
    const end = at + ev.length;
    if (isLetter(hay[at - 1]) || isLetter(hay[end])) continue;
    let i = end + (skip.exec(hay.slice(end))?.[0].length ?? 0);
    if (i >= hay.length) continue;
    let c = closes(i);
    if (!c) {
      const tok = /^[\p{L}\p{N}]+/u.exec(hay.slice(i))?.[0];
      if (!tok || !CLOSE_PARTICLES.has(tok)) return true;
      const j = i + tok.length + (skip.exec(hay.slice(i + tok.length))?.[0].length ?? 0);
      c = closes(j);
      if (!c || c === 'verb') return true; // a particle must lead into an amount/field span, never straight into the verb
      i = j;
    }
    if (c === 'field' && verbs[0] > i) return true;
  }
  return false;
};
const norm = (s: string) => s.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const unique = <T>(rows: T[]) => rows.length === 1 ? rows[0] : null;
const field = (c: Readonly<ActionCandidate>, path: string) => c.fields.find(f => f.path === path);
const string = (c: Readonly<ActionCandidate>, path: string) => { const f = field(c, path); return typeof f?.value === 'string' ? f.value : undefined; };
const numeric = (c: Readonly<ActionCandidate>, path: string) => { const f = field(c, path); return typeof f?.value === 'number' && Number.isFinite(f.value) ? f.value : undefined; };
const valid = (schema: Schema, input: unknown) => { const r = schema.validate(input, { convert: false, allowUnknown: false, stripUnknown: false }); return r.error ? null : r.value as Record<string, unknown>; };
/** Evidence may carry one pair of matching quote marks around the name exactly as the user wrote it (straight " or Hebrew gershayim); the comparison is on the name inside. Anything else stays strict. */
export const unwrapQuotes = (e: string) => { const t = e.trim(); return t.length > 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === '\u05f4' && t.endsWith('\u05f4'))) ? t.slice(1, -1) : e; };
/** Value-free shape of a value/evidence mismatch that is still refused, for the closed-enum rejection log only. It never changes acceptance: the caller rejects either way. Only the enum label leaves this function. */
export const valueEvidenceShape = (value: string, evidence: string): PaymentPartySub => {
  const v = norm(value), e = norm(unwrapQuotes(evidence));
  return v && e.includes(v) ? 'evidence_wider' : e && v.includes(e) ? 'evidence_narrower' : 'value_not_evidence';
};
const named = <T extends { name: string }>(rows: T[], name?: string) => name ? unique(rows.filter(r => norm(r.name) === norm(name))) : null;

const METHODS = { cash: ['cash', 'מזומן'], check: ['check', 'צק', "צ'ק", 'צ׳ק', 'שיק'], bank_transfer: ['bank_transfer', 'העברה'], bit: ['bit', 'ביט'], card: ['card', 'אשראי'] };
const STATUS = { draft: ['draft', 'טיוטה'], active: ['active', 'פעילה', 'פעיל'] };
const MODES={on_spot:['on_spot','במקום'],on_credit:['on_credit','בהקפה','על חשבון','בחוב']};
const TYPES = { regular: ['regular', 'רגילה', 'רגיל'], consignment: ['consignment', 'קונסיגנציה'] };
/** Explicit calendar dates only, no timezone/year/today guesses or model epoch math. */
function date(c: Readonly<ActionCandidate>, path: string): number | undefined {
  const f = field(c, path);
  if (!f || typeof f.value !== 'string' || !f.evidence.includes(f.value)) return undefined;
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f.value), b = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(f.value);
  if (!a && !b) return undefined;
  const [y, mo, d] = a ? [Number(a[1]), Number(a[2]), Number(a[3])] : [Number(b![3]), Number(b![2]), Number(b![1])];
  const ms = Date.UTC(y, mo - 1, d), check = new Date(ms);
  return check.getUTCFullYear() === y && check.getUTCMonth() === mo - 1 && check.getUTCDate() === d ? ms : undefined;
}
function evidence(c: Readonly<ActionCandidate>, text: string): boolean {
  if (c.target && (!text.includes(c.target.evidence) || !c.target.evidence.includes(c.target.label))) return false;
  return c.fields.every(f => text.includes(f.evidence) &&
    (typeof f.value !== 'string' || ['type', 'status', 'method','mode'].includes(f.path) || f.evidence.includes(f.value)) &&
    (typeof f.value !== 'number' || wholeNumericEvidence(f.value,f.evidence,text)));
}
/** Read-only owner-scoped resolver. No allocation from a larger box pool. A
 * requested product+carton count resolves only if it identifies the ENTIRE
 * unique eligible box set; otherwise a clarification is required. Existing
 * server-selected preflight/previous action box IDs can be reused exactly.
 * Core must revalidate all selections with locks in review/commit. */
export type BusinessResolutionRejectionCode='preconditions'|'typed_field'|'season_not_unique'|'intent'|'payment_currency'|'payment_party'|'payment_method'|'payment_amount'|'payment_paid_date'|'payment_due_date'|'payment_schema';
/** Closed value-free sub-reasons for payment_party. Booleans and counts only, never text. */
export const PAYMENT_PARTY_SUBS=['lookup_none','create_pending','customer_span_ambiguous','value_missing','none_in_text','several_in_text','twin_records','value_not_subspan','evidence_not_subspan','occurrence_missing','direction_opposite','value_not_evidence','evidence_wider','evidence_narrower','glued_letter','same_name_other_role'] as const;
export type PaymentPartySub=typeof PAYMENT_PARTY_SUBS[number];
export class BusinessActionCandidateResolver {
  private readonly m: EntityManager;
  constructor(source: DataSource | EntityManager, private readonly rejectionDiagnostic?: (code:BusinessResolutionRejectionCode,sub?:PaymentPartySub)=>void) { this.m = source instanceof DataSource ? source.manager : source; }

  private reject(code:BusinessResolutionRejectionCode,sub?:PaymentPartySub):null {try{this.rejectionDiagnostic?.(code,sub);}catch{/* Observers cannot change safe rejection. */}return null;}

  readonly resolve: ServerActionCandidateResolver = async (c, text, ctx) => {
    if (!parseActionCandidates({ outcome: 'propose', candidates: [c] }) || !KINDS.includes(c.kind) || !affirmativeActionText(text,c) || !evidence(c, text)||!alignedLineEvidence(c,text)||!fullExplicitNames(c,text) || !Number.isSafeInteger(ctx.ownerId) || ctx.ownerId < 1) return this.reject('preconditions');
    // A supplied typed field is either consumed or refused, never converted to
    // undefined and silently replaced with an owned-record/default value.
    if(c.fields.some(f=>(/^(?:amount|consignmentPercent|lines\.\d+\.(?:cartons|boxCount|itemsPerBox|unitCost|boxPrice|overridePrice|overrideBoxPrice))$/u.test(f.path)&&typeof f.value!=='number')||(['season','supplier','customer'].includes(f.path)&&typeof f.value!=='string')))return this.reject('typed_field');
    const season = await this.season(c, ctx);
    if (!season) return this.reject('season_not_unique');
    if (!this.intent(c.kind, text)) return this.reject('intent');
    const one = c.kind.startsWith('payment.') ? await this.payment(c, ctx, season,text)
      : c.kind.startsWith('purchase.') ? await this.purchase(c, ctx, season,text)
      : c.kind.startsWith('order.')||c.kind==='sale.create' ? await this.order(c, ctx, season,text)
      : c.kind === 'check.redeem' ? await this.check(c, ctx, season)
      : await this.closing(c, text, ctx, season);
    return one ? [one] : null;
  };

  /** Catalog resolver extra registry lacks raw text. Bind it from the outer
   * trusted caller, do not reconstruct evidence from model candidate fields. */
  registry(userText: string): Partial<Record<AssistantActionKind, (c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>) => Promise<AssistantAction | null>>> {
    return Object.fromEntries(KINDS.map(kind => [kind, async (c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>) => (await this.resolve(c, userText, ctx))?.[0] ?? null]));
  }

  private intent(kind: AssistantActionKind, text: string): boolean {
    const noun = kind==='sale.create'?/מכיר|מכרתי|sale/i:kind.startsWith('order.') ? /הזמנ|order/i : kind.startsWith('purchase.') ? /רכיש|קניתי|purchase/i : kind.startsWith('payment.') ? /תשלום|שילמ|שילם|payment|paid/i : kind === 'check.redeem' ? /צק|צ'ק|צ׳ק|שיק|check/i : /עונה|season/i;
    const verb=mutationVerbPattern(kind);
    const visible=literalMask(text);return visible!==null&&noun.test(visible)&&verb.test(visible);
  }
  private async season(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>) {
    const rows = await this.m.find(SeasonEntity, { where: { userId: ctx.ownerId } });
    const label = string(c, 'season');
    return label ? named(rows, label) : rows.find(s => s.id === ctx.currentSeasonId) ?? null;
  }
  private async party(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, supplier: boolean, label?: string, paymentText?:string) {
    const rows = supplier ? await this.m.find(SupplierEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } }) : await this.m.find(CustomerEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } });
    if(c.kind==='payment.customer'&&paymentText!==undefined&&ambiguousPaymentCustomerSpan(paymentText,rows.map(r=>r.name),c))return null;
    const actual = named(rows, label ?? string(c, supplier ? 'supplier' : 'customer'));
    if (actual) return { id: actual.id as number | { $ref: string }, name: actual.name };
    const pending = (ctx.resolvedActions ?? []).filter(a => a.kind === (supplier ? 'supplier.create' : 'customer.create') && a.ref && norm(String(a.input?.['name'])) === norm(label ?? string(c, supplier ? 'supplier' : 'customer') ?? ''));
    // Never shadow any existing record, including an archived name.
    if (pending.length !== 1 || rows.some(r => norm(r.name) === norm(String(pending[0].input?.['name'])))) return null;
    return { id: { $ref: pending[0].ref! }, name: String(pending[0].input?.['name']) };
  }
  private async shorterThanWrittenName(name: string, id: number, supplier: boolean, ctx: Readonly<ActionChatContext>, text: string): Promise<boolean> {
    const rows = supplier ? await this.m.find(SupplierEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } }) : await this.m.find(CustomerEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } });
    const hay = norm(text), short = norm(name);
    return rows.some(r => {
      if (r.id === id) return false;
      const long = norm(r.name);
      if (!long.startsWith(short + ' ')) return false;
      for (let at = hay.indexOf(long); at >= 0; at = hay.indexOf(long, at + 1)) {
        const before = hay[at - 1], after = hay[at + long.length];
        const startOk = at === 0 || !/[\p{L}\p{N}]/u.test(before) || (/\p{L}/u.test(before) && (at === 1 || !/[\p{L}\p{N}]/u.test(hay[at - 2])));
        if (startOk && (after === undefined || !/[\p{L}\p{N}]/u.test(after))) return true;
      }
      return false;
    });
  }
  /** Only after the exact lookup failed, and only when no party is being created in this turn and the existing customer-span ambiguity check passes. */
  private async sourceParty(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, supplier: boolean, text: string, why: { sub?: PaymentPartySub }): Promise<{ id: number; name: string } | null> {
    if ((ctx.resolvedActions ?? []).some(a => a.kind === (supplier ? 'supplier.create' : 'customer.create'))) { why.sub = 'create_pending'; return null; }
    const rows = supplier ? await this.m.find(SupplierEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } }) : await this.m.find(CustomerEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } });
    if (c.kind === 'payment.customer' && ambiguousPaymentCustomerSpan(text, rows.map(r => r.name), c)) { why.sub = 'customer_span_ambiguous'; return null; }
    const f = field(c, supplier ? 'supplier' : 'customer');
    const v = typeof f?.value === 'string' ? f.value : undefined;
    const row = sourceBoundParty(text, rows, v, f?.evidence);
    if (!row) why.sub = sourceBindWhy(text, rows, v, f?.evidence) ?? 'lookup_none';
    return row ? { id: row.id, name: row.name } : null;
  }
  private async payment(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, season: SeasonEntity,text:string): Promise<AssistantAction | null> {
    const supplier = c.kind === 'payment.supplier';
    let party = await this.party(c, ctx, supplier,undefined,text), sourceBound=false;
    const why: { sub?: PaymentPartySub } = {};
    if (!party) { const alt = await this.sourceParty(c, ctx, supplier, text, why); if (alt) { party = alt; sourceBound = true; } }
    // Exact lookup hit a SHORTER row name while the user's own words contain a longer active row name that starts with it (e.g. rows "X" and "X Y", text "X Y paid"): the model's shortened value is not a safe binding, so ask.
    if (party && !sourceBound && typeof party.id === 'number' && await this.shorterThanWrittenName(party.name, party.id, supplier, ctx, text)) return this.reject('payment_party', 'customer_span_ambiguous');
    // The kind's own role noun directly AFTER an exactly matched (model-supplied) name: the text may name a longer, unknown party, so the exact short row is not a safe binding.
    if (party && !sourceBound && typeof party.id === 'number' && (roleNounFollowsName(text, unwrapQuotes(String(field(c, supplier ? 'supplier' : 'customer')?.evidence ?? '')).trim()) || unclosedNameSpan(text, party.name, c.kind, c.fields.filter(f => f.path !== (supplier ? 'supplier' : 'customer')).map(f => ({ path: f.path, evidence: String(f.evidence ?? '') }))))) return this.reject('payment_party', 'customer_span_ambiguous');
    // Refund/credit/return wording is not a plain payment: refuse so the user is asked (supplier returns/credits are a separate open action). Whole tokens only; the only prefix handled is one-to-two Hebrew attached letters on the token itself.
    const visibleText = literalMask(text);
    if (visibleText === null) return this.reject('intent');
    // The resolver receives the payment's own bound clause. The party's own evidence is removed first so a name cannot trigger the refund check.
    // A source-bound party is guarded on its full canonical name as written by the user, not on the model's shortened evidence.
    const partyEvidence = sourceBound ? party?.name : field(c, supplier ? 'supplier' : 'customer')?.evidence;
    if (paymentRefundToken(partyEvidence ? visibleText.split(partyEvidence).join(' ') : visibleText)) return this.reject('intent');
    if (party) {
      const occ = partyOccurrences(text, literalMask(text) ?? text, partyEvidence);
      if (!occ.length) return this.reject('payment_party', 'occurrence_missing');
      if (occ.some(o => oppositeDirection(o, supplier))) return this.reject('payment_party', 'direction_opposite');
      // SCRATCH reject-only rules (candidate, not adopted). (1) The model's party value must equal its own evidence: a value that drops letters the evidence keeps is a guess about the name. (2) A bare Hebrew letter glued to the name (no role word, no quote) can be a preposition or part of the name, so the server does not choose: ask. Explicit forms (מלקוח X, לספק X, quoted) still pass.
      if (!sourceBound && partyEvidence !== undefined && norm(String(field(c, supplier ? 'supplier' : 'customer')?.value ?? '')) !== norm(unwrapQuotes(partyEvidence))) return this.reject('payment_party', valueEvidenceShape(String(field(c, supplier ? 'supplier' : 'customer')?.value ?? ''), partyEvidence));
      if (occ.some(o => o.glued)) return this.reject('payment_party', 'glued_letter');
      // Same name (existing row or created in this same turn) as both customer and supplier: every occurrence must carry the matching role word.
      const otherRows = supplier ? await this.m.find(CustomerEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } }) : await this.m.find(SupplierEntity, { where: { userId: ctx.ownerId, archivedAt: IsNull() } });
      const otherCreate = supplier ? 'customer.create' : 'supplier.create';
      const sameName = otherRows.some(r => norm(r.name) === norm(party.name)) || (ctx.resolvedActions ?? []).some(a => a.kind === otherCreate && norm(String(a.input?.['name'])) === norm(party.name));
      if (sameName && occ.some(o => o.role !== (supplier ? 'supplier' : 'customer'))) return this.reject('payment_party', 'same_name_other_role');
    }
    const method = literalEnumValue<PaymentMethod>(field(c, 'method'), METHODS,text), amount = numeric(c, 'amount'), paidAt = date(c, 'paidAt');
    if (!paymentAmountCurrencyEvidence(field(c,'amount'),text)) return this.reject('payment_currency');
    if (!party || !method || amount === undefined || paidAt === undefined) return !party ? this.reject('payment_party', why.sub ?? 'lookup_none') : this.reject(!method?'payment_method':amount===undefined?'payment_amount':'payment_paid_date');
    const dueDate = date(c, 'dueDate');
    if (field(c, 'dueDate') && dueDate === undefined) return this.reject('payment_due_date');
    const input = valid(supplier ? createSupplierPaymentSchema : createPaymentSchema, { seasonId: season.id, [supplier ? 'supplierId' : 'customerId']: typeof party.id === 'number' ? party.id : 1, method, amount, paidAt, ...(dueDate === undefined ? {} : { dueDate }) });
    if (!input) return this.reject('payment_schema');
    return { kind: c.kind, input: { ...input, [supplier ? 'supplierId' : 'customerId']: party.id } };
  }
  private async check(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, season: SeasonEntity): Promise<AssistantAction | null> {
    if (!c.target || c.fields.length) return null;
    const payments = await this.m.find(PaymentEntity, { where: { userId: ctx.ownerId, seasonId: season.id, method: PaymentMethod.Check, redeemedAt: IsNull(), dueDate: Not(IsNull()) }, relations: { customer: true, supplier: true } });
    const row = unique(payments.filter(p => norm(p.customer?.name ?? p.supplier?.name ?? '') === norm(c.target!.label)));
    return row ? { kind: c.kind, targetId: row.id } : null;
  }
  private lineGroups(c: Readonly<ActionCandidate>): Map<number, ActionCandidateField[]> | null {
    const groups = new Map<number, ActionCandidateField[]>();
    for (const f of c.fields.filter(f => f.path.startsWith('lines.'))) {
      const n = Number(f.path.split('.')[1]); if (!Number.isSafeInteger(n) || n < 0 || n > 19) return null;
      groups.set(n, [...(groups.get(n) ?? []), { ...f, path: f.path.split('.')[2] }]);
    }
    if ([...groups.keys()].sort((a,b) => a-b).some((n, i) => n !== i)) return null;
    return groups;
  }
  private async purchase(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, season: SeasonEntity,text:string): Promise<AssistantAction | null> {
    let existing: PurchaseEntity | null = null;
    if (c.kind !== 'purchase.create') {
      const rows = await this.m.find(PurchaseEntity, { where: { userId: ctx.ownerId, seasonId: season.id }, relations: { supplier: true, lines: { product: true } } });
      existing = c.target ? unique(rows.filter(p => norm(p.supplier.name) === norm(c.target!.label))) : null;
      if (!existing) return null;
      if (['purchase.activate', 'purchase.remove'].includes(c.kind)) return c.fields.length ? null : { kind: c.kind, targetId: existing.id };
      if (existing.status === PurchaseStatus.Fulfilled || existing.lines?.some(l => l.arrivedBoxCount > 0)) return null;
    }
    const party = string(c, 'supplier') ? await this.party(c, ctx, true) : existing ? { id: existing.supplierId, name: existing.supplier.name } : null;
    const type = field(c, 'type') ? literalEnumValue<GoodsType>(field(c, 'type'), TYPES,text) : existing?.type;
    const status = field(c, 'status') ? literalEnumValue<PurchaseStatus>(field(c, 'status'), STATUS,text) : existing?.status;
    if (!party || !type || !status) return null;
    // Do not erase an explicitly supplied, conditionally forbidden field before
    // the shared schema can reject it. Never execute only the regular subset.
    if (type === GoodsType.Regular && field(c, 'consignmentPercent')) return null;
    const groups = this.lineGroups(c); if (!groups) return null;
    const products = await this.m.find(ProductEntity, { where: { userId: ctx.ownerId, categoryId: season.categoryId, archivedAt: IsNull(), ...(typeof party.id === 'number' ? { supplierId: party.id } : {}) } });
    const lines: Record<string, unknown>[] = [];
    for (const fields of groups.values()) {
      if(type===GoodsType.Consignment&&fields.some(f=>f.path==='unitCost'||f.path==='boxPrice'))return null;
      const item = { ...c, fields }, product = named(products, string(item, 'product'));
      if (!product || typeof party.id !== 'number' || product.supplierId !== party.id || fields.some(f => !['product', 'boxCount', 'itemsPerBox', 'unitCost', 'boxPrice'].includes(f.path))) return null;
      const boxCount = numeric(item, 'boxCount'), itemsPerBox = numeric(item, 'itemsPerBox');
      if (!/(?:ארגז|קרטו|carton|boxes)/i.test(field(item, 'boxCount')?.evidence ?? '') || !/(?:יחיד|units|items)/i.test(field(item, 'itemsPerBox')?.evidence ?? '')) return null;
      if (field(item, 'unitCost') && !/(?:ליחיד|per unit)/i.test(field(item, 'unitCost')!.evidence)) return null;
      if (field(item, 'boxPrice') && !/(?:לארגז|לקרטו|per box|per carton)/i.test(field(item, 'boxPrice')!.evidence)) return null;
      if (boxCount === undefined || itemsPerBox === undefined) return null;
      lines.push({ productId: product.id, boxCount, itemsPerBox, ...(field(item, 'unitCost') ? { unitCost: numeric(item, 'unitCost') } : {}), ...(field(item, 'boxPrice') ? { boxPrice: numeric(item, 'boxPrice') } : {}) });
    }
    if (!groups.size && existing) for (const l of existing.lines ?? []) lines.push({ productId: l.productId, boxCount: l.boxCount, itemsPerBox: l.itemsPerBox, ...(l.unitCost == null ? {} : { unitCost: l.unitCost }), ...(l.boxPrice == null ? {} : { boxPrice: l.boxPrice }) });
    const percent = field(c, 'consignmentPercent') ? numeric(c, 'consignmentPercent') : existing?.consignmentPercent;
    const input = valid(existing ? updatePurchaseSchema : createPurchaseSchema, { seasonId: season.id, supplierId: typeof party.id === 'number' ? party.id : 1, type, status,
      ...(type === GoodsType.Consignment ? { consignmentPercent: percent } : {}), lines, ...(existing ? { expectedRevision: existing.revision } : {}) });
    return input ? { kind: c.kind, ...(existing ? { targetId: existing.id } : {}), input: { ...input, supplierId: party.id } } : null;
  }
  private async order(c: Readonly<ActionCandidate>, ctx: Readonly<ActionChatContext>, season: SeasonEntity,text:string): Promise<AssistantAction | null> {
    let rows: SaleEntity[] = [];
    if (!['order.create','sale.create'].includes(c.kind)) {
      const all = await this.m.find(SaleEntity, { where: { userId: ctx.ownerId, seasonId: season.id, mode: SaleMode.PreOrder }, relations: { customer: true, box: { product: true, goodsReceipt: true } }, order: { id: 'ASC' } });
      const matching = all.filter(r => c.target && norm(r.customer.name) === norm(c.target.label));
      if (new Set(matching.map(r => r.transactionId)).size !== 1 || matching.some(r => r.pickedUp)) return null;
      rows = matching;
      if (['order.cancel', 'order.activate', 'order.pickup'].includes(c.kind)) return c.fields.length ? null : { kind: c.kind, targetId: rows[0].id };
    }
    const party = string(c, 'customer') ? await this.party(c, ctx, false) : rows.length ? { id: rows[0].customerId, name: rows[0].customer.name } : null;
    const boundCustomer=ctx.recoveredReferences?.find(r=>r.kind==='customer'&&norm(r.name)===norm(string(c,'customer')??''));
    if(boundCustomer&&(!party||party.id!==boundCustomer.id))return null;
    const mode=c.kind==='sale.create'?literalEnumValue<SaleMode>(field(c,'mode'),MODES,text):SaleMode.PreOrder;
    const status = field(c, 'status') ? literalEnumValue<OrderStatus>(field(c, 'status'), STATUS,text) : rows[0]?.status;
    if (!party || !mode || mode===SaleMode.PreOrder&&!status || mode!==SaleMode.PreOrder&&field(c,'status')) return null;
    const groups = this.lineGroups(c); if (!groups) return null;
    const products = await this.m.find(ProductEntity, { where: { userId: ctx.ownerId, categoryId: season.categoryId, archivedAt: IsNull() } });
    const lines: Record<string, unknown>[] = [];
    for (const fields of groups.values()) {
      const item = { ...c, fields }, product = named(products, string(item, 'product'));
      const boundProduct=ctx.recoveredReferences?.find(r=>r.kind==='product'&&norm(r.name)===norm(string(item,'product')??''));
      if(boundProduct&&(boundProduct.categoryId!==season.categoryId||!product||product.id!==boundProduct.id))return null;
      const cartons = numeric(item, 'cartons');
      if (!/(?:ארגז|קרטו|carton|boxes)/i.test(field(item, 'cartons')?.evidence ?? '')) return null;
      if (field(item, 'overridePrice') && !/(?:ליחיד|per unit)/i.test(field(item, 'overridePrice')!.evidence)) return null;
      if (field(item, 'overrideBoxPrice') && !/(?:לארגז|לקרטו|per box|per carton)/i.test(field(item, 'overrideBoxPrice')!.evidence)) return null;
      if (!product || cartons === undefined || !Number.isInteger(cartons) || cartons < 1 || fields.some(f => !['product', 'cartons', 'overridePrice', 'overrideBoxPrice'].includes(f.path))) return null;
      let boxes: BoxEntity[];
      const old = rows.filter(r => r.box.productId === product.id);
      if (old.length === cartons) boxes = old.map(r => r.box);
      else {
        const available = await this.m.find(BoxEntity, { where: { userId: ctx.ownerId, seasonId: season.id, productId: product.id, closedAs: IsNull() }, relations: { product: true, goodsReceipt: true }, order: { id: 'ASC' } });
        const claims = await this.m.find(SaleEntity, { where: { userId: ctx.ownerId, seasonId: season.id, status: Not(OrderStatus.Draft) } });
        const others = new Set(claims.filter(s => !rows.some(r => r.id === s.id)).map(s => s.boxId));
        boxes = available.filter(b => !others.has(b.id));
        // No slice(0,count): a larger pool needs an existing server-approved preflight selection.
        if (boxes.length !== cartons) return null;
      }
      const unit = numeric(item, 'overridePrice'), boxPrice = numeric(item, 'overrideBoxPrice');
      if (field(item, 'overridePrice') && unit === undefined || field(item, 'overrideBoxPrice') && boxPrice === undefined) return null;
      for (const b of boxes) lines.push({ boxId: b.id, ...(unit === undefined ? {} : { overridePrice: unit }), ...(boxPrice === undefined ? {} : { overrideBoxPrice: boxPrice }) });
    }
    if (!groups.size && rows.length) for (const r of rows) lines.push({ boxId: r.boxId, ...(r.overridePrice == null ? {} : { overridePrice: r.overridePrice }), ...(r.overrideBoxPrice == null ? {} : { overrideBoxPrice: r.overrideBoxPrice }) });
    const input = valid(rows.length ? updateOrderSchema : createSaleSchema, { seasonId: season.id, customerId: typeof party.id === 'number' ? party.id : 1, mode, ...(mode===SaleMode.PreOrder?{status}:{}), lines, ...(rows.length ? { expectedRevision: rows[0].revision } : {}) });
    return input ? { kind: c.kind, ...(rows.length ? { targetId: rows[0].id } : {}), input: { ...input, customerId: party.id } } : null;
  }
  private async closing(c: Readonly<ActionCandidate>, text: string, ctx: Readonly<ActionChatContext>, season: SeasonEntity): Promise<AssistantAction | null> {
    // Closing a season is not permission to guess a subset of stock. Reuse an
    // exact existing proposal selection, or require explicit ALL-unsold choice.
    const prior = (ctx.previousActions ?? []).filter(a => a.kind === 'season.close' && a.input?.['seasonId'] === season.id);
    if (prior.length === 1 && valid(approveClosingSchema, prior[0].input)) return { kind: c.kind, input: { ...prior[0].input } };
    if (!/(?:כל|כולו|הכל)/.test(text) || !/(?:מלאי|קרטונים|סחורה)/.test(text)) return null;
    const claimed = new Set((await this.m.find(SaleEntity, { where: { userId: ctx.ownerId, seasonId: season.id } })).map(s => s.boxId));
    const boxes = await this.m.find(BoxEntity, { where: { userId: ctx.ownerId, seasonId: season.id, closedAs: IsNull() }, order: { id: 'ASC' } });
    const input = valid(approveClosingSchema, { seasonId: season.id, boxIds: boxes.filter(b => !claimed.has(b.id)).map(b => b.id) });
    return input ? { kind: c.kind, input } : null;
  }
}
