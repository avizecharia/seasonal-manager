jest.mock('../../Shared/Tenant/Tenant.helpers',()=>({currentUserId:()=>11}));
import { BusinessActionAdapter } from './BusinessAction.adapter';
import { PaymentService } from '../../Payment/Service/Payment.servise';
import { AssistantActionCore } from './AssistantAction.core';
import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { isTokenSubspan, nameOccursInText, sourceBoundParty } from './AssistantAction.payment-party-source';
import { season, product, box, realProducts, realPurchases, realPayments, spot, preOrder } from './AssistantAction.dummy-fixture';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';

/**
 * Payment-only source binding. The user typed the FULL owned name; the model may return a shortened value. The server binds only when exactly one
 * owned full name is a whole-token literal in the bound text and the model value and evidence are whole-token sub-spans of it. Everything else
 * keeps refusing. SCOPE LIMIT, pinned below: the earlier clause binder still requires every token of the user's clause outside the model's evidence to be scaffold
 * vocabulary, so a shortened value helps only where the dropped words are scaffold nouns such as לקוח / ספק (e.g. owned name "UIQA לקוח"). A dropped ordinary name
 * word ("דנה" for "דנה כהן") is still refused by the binder before the resolver, unchanged. Labels: ACCEPT (new), STAYS_ACCEPTED (unchanged), REFUSE (must never bind). Offline, dummy data, static codes only.
 */
const f = (path: string, value: string | number, evidence = String(value)) => ({ path, value, evidence });
const DD = '26.11.2026', ISO = '2026-11-26';
const C = (id: number, name: string, x: object = {}) => ({ id, name, userId: 11, archivedAt: null, ...x });
const ds = (customers: unknown[], suppliers: unknown[]) => {
  const data = new Map<unknown, unknown[]>([[SeasonEntity, [season]], [CustomerEntity, customers], [SupplierEntity, suppliers], [ProductEntity, realProducts], [BoxEntity, [box]], [SaleEntity, [spot, preOrder]], [PurchaseEntity, realPurchases], [PaymentEntity, realPayments]]);
  const m = { find: (async (entity: unknown) => data.get(entity) ?? []), findOne: (async () => null), query: (async () => []), createQueryBuilder: (() => undefined) };
  return { ...m, manager: m } as never;
};
const base = [C(17, 'UIQA לקוח'), C(24, 'UIQA דנה Cohen')];
const sups = [C(10, 'UIQA ספק'), C(18, 'UIQA ספק Fresh Farm'), C(8, 'ספק דמה')];
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined); });
afterEach(() => warn.mockRestore());
const envC = (party: unknown[], date: unknown[] = [f('paidAt', DD)], kind = 'payment.customer') => ({ outcome: 'propose', candidates: [{ kind, fields: [...party, f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), ...date] }] });
async function run(text: string, e: unknown, customers: unknown[] = base, suppliers: unknown[] = sups) {
  warn.mockClear();
  const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => e } as never;
  const r = await new AssistantActionRouter(ds(customers, suppliers), managed).interpret(text, 13, 11, 233) as unknown as { status: string; actions?: { kind: string; input: Record<string, unknown> }[] };
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/UIQA|Fresh|דמה|Cohen/);
  return r;
}
const envS = (party: unknown[]) => ({ outcome: 'propose', candidates: [{ kind: 'payment.supplier', fields: [...party, f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקלים'), f('paidAt', '2026-11-21')] }] });
const TS = (name: string) => `רשום תשלום לספק ${name} של 50 שקלים במזומן בתאריך 2026-11-21`;
const T = (d = DD) => `UIQA לקוח שילם 50 שקל במזומן בתאריך ${d}`;
const bound = (r: Awaited<ReturnType<typeof run>>, key: string, id: number) => { expect(r.status).toBe('recognized'); expect(r.actions).toHaveLength(1); expect(r.actions![0].input[key]).toBe(id); };
const refused = (r: Awaited<ReturnType<typeof run>>) => { expect(r.status).toBe('clarification'); expect(r.actions ?? []).toHaveLength(0); };

describe('pure helpers', () => {
  it('whole-token sub-span only', () => {
    expect(isTokenSubspan('UIQA', 'UIQA לקוח')).toBe(true);
    expect(isTokenSubspan('לקוח', 'UIQA לקוח')).toBe(true);
    expect(isTokenSubspan('UIQ', 'UIQA לקוח')).toBe(false);
    expect(isTokenSubspan('', 'UIQA לקוח')).toBe(false);
    expect(isTokenSubspan('לקוח UIQA', 'UIQA לקוח')).toBe(false);
    expect(isTokenSubspan('UIQA לקוח חדש', 'UIQA לקוח')).toBe(false);
  });
  it('name occurrence is token bounded', () => {
    expect(nameOccursInText('UIQA לקוח שילם', 'UIQA לקוח')).toBe(true);
    expect(nameOccursInText('UIQA לקוחות שילם', 'UIQA לקוח')).toBe(false);
    expect(nameOccursInText('xUIQA לקוח שילם', 'UIQA לקוח')).toBe(false);
  });
  it('the party id comes only from the owned list, never from model text', () => {
    const rows = [{ id: 1, name: 'דנה כהן' }];
    expect(sourceBoundParty('רשום תשלום מלקוח דנה כהן', rows, 'דנה', 'דנה')).toBe(rows[0]);
    expect(sourceBoundParty('רשום תשלום מלקוח דנה כהן', rows, 'רונית', 'דנה')).toBeNull();
    expect(sourceBoundParty('רשום תשלום מלקוח דנה כהן', [{ id: 1, name: 'דנה כהן' }, { id: 2, name: 'דנה  כהן' }], 'דנה', 'דנה')).toBeNull();
  });
});

describe('ACCEPT: model shortened a full owned name that the user wrote', () => {
  it('STAYS_ACCEPTED: value and evidence equal the full name', async () => bound(await run(T(), envC([f('customer', 'UIQA לקוח')])), 'customerId', 17));
  it('shortened to the first token', async () => bound(await run(T(), envC([f('customer', 'UIQA', 'UIQA לקוח')])), 'customerId', 17));
  it('shortened value and shortened evidence', async () => bound(await run(T(), envC([f('customer', 'UIQA', 'UIQA')])), 'customerId', 17));
  it('ISO date text', async () => bound(await run(T(ISO), envC([f('customer', 'UIQA', 'UIQA לקוח')], [f('paidAt', ISO)])), 'customerId', 17));
  it('STAYS_ACCEPTED supplier: full value and evidence', async () => bound(await run(TS('מטעי הגליל'), envS([f('supplier', 'מטעי הגליל')]), base, [...sups, C(40, 'מטעי הגליל')]), 'supplierId', 40));
});

describe('SCOPE LIMIT: refused before the resolver by the unchanged clause binder', () => {
  it('supplier written as לספק <name> with a shortened value stays refused by the existing explicit-span precondition', async () => refused(await run(TS('UIQA ספק'), envS([f('supplier', 'UIQA', 'UIQA ספק')]), base, [...sups, C(40, 'UIQA ספק')])));
  it('a shortened ordinary name word is still refused (not repaired by this stage)', async () => {
    const ss = [...sups, C(40, 'מטעי הגליל')];
    refused(await run(TS('מטעי הגליל'), envS([f('supplier', 'הגליל', 'מטעי הגליל')]), base, ss));
    refused(await run(TS('מטעי הגליל'), envS([f('supplier', 'הגליל', 'הגליל')]), base, ss));
  });
  it('quoted form with a shortened value is refused by the binder (pre-existing)', async () => refused(await run('הלקוח "UIQA לקוח" שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA לקוח')]))));
  it('the scaffold noun alone, or evidence that leaves a quoted name word uncovered', async () => {
    refused(await run(T(), envC([f('customer', 'לקוח', 'UIQA לקוח')])));
    refused(await run('הלקוח "UIQA לקוח" שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA')])));
  });
});

describe('REFUSE: never repaired, never guessed', () => {
  it('two owned names present in the same text (prefix of a longer owned name): no longest-match choice', async () => {
    const cs = [C(17, 'UIQA לקוח'), C(30, 'UIQA לקוח חדש')];
    refused(await run('UIQA לקוח חדש שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA לקוח חדש')]), cs));
    refused(await run('UIQA לקוח חדש שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA')]), cs));
  });
  it('two different owned names in one phrase', async () => {
    refused(await run('UIQA לקוח UIQA דנה Cohen שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA')])));
  });
  it('supplier prefix twins (UIQA ספק inside UIQA ספק Fresh Farm)', async () => {
    refused(await run(TS('UIQA ספק Fresh Farm'), envS([f('supplier', 'UIQA', 'UIQA ספק')])));
  });
  it('two active owned records with the same name, or a case/space twin', async () => {
    refused(await run(T(), envC([f('customer', 'UIQA', 'UIQA לקוח')]), [C(17, 'UIQA לקוח'), C(31, 'UIQA לקוח')]));
    refused(await run(T(), envC([f('customer', 'UIQA', 'UIQA לקוח')]), [C(17, 'UIQA לקוח'), C(31, 'uiqa  לקוח')]));
  });
  it('archived twin is excluded by the owned-list read, so it neither binds nor blocks (read filters archivedAt)', async () => {
    // The fake read returns rows as given; the resolver queries archivedAt IS NULL in production. This pins that an unarchived unique row binds.
    bound(await run(T(), envC([f('customer', 'UIQA', 'UIQA לקוח')]), [C(17, 'UIQA לקוח')]), 'customerId', 17);
  });
  it('same name as customer and supplier without a role word on the occurrence', async () => {
    refused(await run(T(), envC([f('customer', 'UIQA', 'UIQA לקוח')]), [C(17, 'UIQA לקוח')], [C(10, 'UIQA לקוח')]));
  });
  it('direction: opposite letter before a role word, glued preposition letter', async () => {
    refused(await run('שילמתי ללקוח UIQA לקוח 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA לקוח')])));
    refused(await run('מUIQA לקוח שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA לקוח')])));
  });
  it('model value or evidence that is not a whole-token sub-span of the matched name', async () => {
    refused(await run(T(), envC([f('customer', 'UIQ', 'UIQA לקוח')])));
    refused(await run(T(), envC([f('customer', 'UIQA לקוח חדש', 'UIQA לקוח')])));
    refused(await run(T(), envC([f('customer', 'דנה', 'UIQA לקוח')])));
    refused(await run(T(), envC([f('customer', 'לקוח UIQA', 'UIQA לקוח')])));
  });
  it('value that points at a different owned record than the text', async () => {
    refused(await run(T(), envC([f('customer', 'דנה', 'UIQA דנה Cohen')])));
  });
  it('no owned name in the text (unknown person): refuse, never auto-create', async () => {
    refused(await run('דני כהן שילם 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'דני', 'דני כהן')])));
  });
  it('refund wording and wrong kind', async () => {
    refused(await run('UIQA לקוח החזיר 50 שקל במזומן בתאריך ' + DD, envC([f('customer', 'UIQA', 'UIQA לקוח')])));
    refused(await run(TS('UIQA לקוח'), envS([f('supplier', 'UIQA', 'UIQA לקוח')])));
  });
});

// Resolver-level (no router/binder), same harness as party-clarify.spec.ts. Covers supplier parity and the pending-create guard.
import {BusinessActionCandidateResolver} from './AssistantAction.business-resolver';
import {AssistantActionResolver} from './AssistantAction.resolver';
import {resolveActionCandidates} from './AssistantAction.candidate';
import {parseMechanicalActionModelCandidates} from './AssistantAction.mechanical-wire';
const TBL:any[]=[[SeasonEntity,'seasons'],[CustomerEntity,'customers'],[SupplierEntity,'suppliers'],[ProductEntity,'products'],[SaleEntity,'sales'],[PurchaseEntity,'purchases'],[BoxEntity,'boxes'],[PaymentEntity,'payments']];
const rseasons=[{id:1,userId:11,name:'ארבעת המינים 2026',categoryId:7}];
const O=(id:number,n:string)=>({id,userId:11,name:n,archivedAt:null});
const rtail=' של 50 שקלים במזומן בתאריך 2026-11-21';
const rres=async(kind:string,text:string,cs:any[],ss:any[],v:string,e:string)=>{
  const seed:any={seasons:rseasons,customers:cs,suppliers:ss};
  const mgr:any={find:async(en:any,o:any)=>{for(const[ent,k]of TBL)if(en===ent)return(seed[k]??[]).filter((r:any)=>r.userId===o.where.userId);throw new Error('unplanned_read');}};
  const reads:any={listCustomers:async(o:number)=>cs.filter((r:any)=>r.userId===o),listSuppliers:async(o:number)=>ss.filter((r:any)=>r.userId===o),listProducts:async()=>[],listSeasons:async()=>rseasons};
  const w={a:[{k:kind,f:[{p:kind==='payment.customer'?'customer':'supplier',v,e},{p:'amount',v:50,e:'50 שקלים'},{p:'method',v:'cash',e:'במזומן'},{p:'paidAt',v:'2026-11-21',e:'2026-11-21'}]}],c:'ok'};
  const env=parseMechanicalActionModelCandidates(w as any);expect(env).toBeTruthy();
  const b=new BusinessActionCandidateResolver(mgr,()=>undefined);const r=new AssistantActionResolver(reads,b.registry(text));
  return resolveActionCandidates(env as any,text,(cc:any,s:string)=>r.resolve(cc,s,{currentSeasonId:1,ownerId:11,conversationId:1,previousActions:[]}),()=>undefined);
};
describe('resolver-level source binding (supplier parity, exact-input equivalence)',()=>{
  it('supplier (wording without לספק, which the existing explicit-span guard keeps exact): full owned name in text, model shortened to a sub-span -> binds the owned supplier',async()=>{
    const res:any=await rres('payment.supplier','רשום תשלום עבור UIQA ספק'+rtail,[],[O(10,'UIQA ספק')],'UIQA','UIQA ספק');
    expect(res.actions).toBeDefined();expect(JSON.stringify(res.actions)).toContain('10');
  });
  it('supplier: prefix twins refuse, no longest match',async()=>{
    const res:any=await rres('payment.supplier','רשום תשלום עבור UIQA ספק Fresh'+rtail,[],[O(10,'UIQA ספק'),O(11,'UIQA ספק Fresh')],'UIQA','UIQA ספק');
    expect(res.actions).toBeUndefined();
  });
  it('supplier: shortened value that is not a sub-span of the text name refuses',async()=>{
    const res:any=await rres('payment.supplier','רשום תשלום עבור UIQA ספק'+rtail,[],[O(10,'UIQA ספק')],'ZZZ','UIQA ספק');
    expect(res.actions).toBeUndefined();
  });
  it('exact full-name input yields the same action as before (value==evidence==name)',async()=>{
    const res:any=await rres('payment.customer','רשום תשלום מלקוח דנה כהן'+rtail,[O(1,'דנה כהן')],[],'דנה כהן','דנה כהן');
    expect(res.actions).toBeDefined();
  });
});

describe('full-path evidence: cross-clause and preview',()=>{
const XT=[
 ['name only in a second clause (note), payment clause names nobody', 'דנה שילמה 50 שקל במזומן בתאריך 2026-11-26 והערה על UIQA לקוח', 'UIQA','UIQA'],
 ['name in a second payment clause, model mixes', 'UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26 ודנה Cohen שילמה 30 שקל במזומן בתאריך 2026-11-26','UIQA','UIQA לקוח'],
 ['other owned name in the second clause', 'UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26 וגם UIQA דנה Cohen שילם 30 שקל במזומן בתאריך 2026-11-26','UIQA','UIQA לקוח'],
] as const;
it.each(XT.map(t=>[...t]))('cross-clause refusal through the full router: %s',async(_n,t,v,e)=>{refused(await run(t as string,envC([f('customer',v as string,e as string)],[f('paidAt',ISO)])));});


it('preview card carries the canonical owned name and the bound id, not the model label',async()=>{
 const r:any=await run('UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26',envC([f('customer','UIQA','UIQA לקוח')],[f('paidAt',ISO)]));
 const action=r.actions[0];
 jest.spyOn(PaymentService,'inTransaction').mockReturnValue({create:async()=>({id:99})} as never);
 const m:any={queryRunner:{isTransactionActive:true},findOneBy:async(e:any,w:any)=>e===SeasonEntity?{...season}:e===CustomerEntity?base.find(c=>c.id===w.id&&c.userId===w.userId)??null:null};
 const res=await new BusinessActionAdapter().apply(m,action,{ownerId:11,now:1} as never);
 expect(res.data.party).toBe('UIQA לקוח');expect(action.input.customerId).toBe(17);expect(JSON.stringify(res.data)).not.toContain('"UIQA"');
});


  it('server confirmation boundary: AssistantActionCore.review returns items with the canonical party and no model label (client card drawing is NOT covered here)', async () => {
    const r: any = await run('UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26', envC([f('customer', 'UIQA', 'UIQA לקוח')], [f('paidAt', ISO)]));
    const actions = r.actions;
    jest.spyOn(PaymentService, 'inTransaction').mockReturnValue({ create: async () => ({ id: 99 }) } as never);
    let inserted: unknown[] = [];
    const m: any = {
      queryRunner: { isTransactionActive: true },
      findOneBy: async (e: unknown, w: { id: number; userId: number }) => e === SeasonEntity ? { ...season } : e === CustomerEntity ? base.find(c => c.id === w.id && c.userId === w.userId) ?? null : null,
      query: async (sql: string, args: unknown[] = []) => {
        if (/FROM assistant_conversation/.test(sql)) return [{ id: 233, kind: 'assistant' }];
        if (/FROM assistant_action_review WHERE owner/.test(sql)) return [];
        if (/^INSERT INTO assistant_action_review/.test(sql)) { inserted = args; return [{ id: args[0], fingerprint: args[6], expires: args[8], preview: JSON.parse(args[7] as string), receipt: null }]; }
        return [];
      },
    };
    const ds: any = { transaction: async (a: unknown, b?: unknown) => (typeof a === 'function' ? a : b as never)(m) };
    const adapter = new BusinessActionAdapter();
    const core = new AssistantActionCore(ds, [adapter], () => true, undefined, { assert: async () => undefined, afterCommit: async () => undefined } as never);
    const view: any = await core.review(233, '11111111-1111-4111-8111-111111111111', actions);
    expect(Object.keys(view).sort()).toEqual(['confirmationId', 'expiresAt', 'fingerprint', 'items', 'receipt']);
    expect(view.items).toHaveLength(1);
    expect(view.items[0]).toEqual({ kind: 'payment.customer', title: 'רישום תשלום מלקוח', data: { season: season.name, party: 'UIQA לקוח', direction: 'from_customer', method: 'cash', amount: 50, paidAt: Date.UTC(2026, 10, 26), dueDate: null, appRecordOnly: true }, refresh: ['payments', 'customers', 'suppliers', 'summary', 'alerts-changed'] });
    expect(JSON.stringify(view.items)).not.toContain('createdId');
    expect(inserted.length).toBeGreaterThan(0);
  });
});
