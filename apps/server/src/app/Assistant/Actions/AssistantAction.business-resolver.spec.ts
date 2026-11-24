import { EntityManager } from 'typeorm';
import { GoodsType, OrderStatus, PaymentMethod, PurchaseStatus, SaleMode } from '@seasonal-manager/shared-types';
import {parseStrictActionModelCandidates,strictActionWireExample} from './AssistantAction.strict-wire';
import { BusinessActionCandidateResolver } from './AssistantAction.business-resolver';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';
import type { ActionCandidate, ActionCandidateField } from './AssistantAction.candidate';
const ctx = { ownerId: 11, conversationId: 8, currentSeasonId: 1, previousActions: [] };
const f = (path: string, value: ActionCandidateField['value'], evidence = String(value)): ActionCandidateField => ({ path, value, evidence });
const customer = { id: 2, name: 'לקוח דמה', userId: 11 }, supplier = { id: 3, name: 'ספק דמה', userId: 11 };
const product = { id: 4, name: 'מוצר דמה', supplierId: 3, categoryId: 9, basePrice: 12, userId: 11 };
const season = { id: 1, name: 'עונת דמה', categoryId: 9, userId: 11 };
const box = { id: 5, productId: 4, seasonId: 1, userId: 11, itemCount: 10, product, goodsReceipt: { type: GoodsType.Regular } };
const sale = { id: 6, customerId: 2, customer, mode: SaleMode.PreOrder, seasonId: 1, userId: 11, transactionId: 'order-x', revision: 3, boxId: 5, box, status: OrderStatus.Active, pickedUp: false };
const purchase = { id: 7, supplierId: 3, supplier, seasonId: 1, userId: 11, revision: 2, status: PurchaseStatus.Draft, type: GoodsType.Regular, lines: [{ productId: 4, product, boxCount: 2, itemsPerBox: 10, unitCost: 4, arrivedBoxCount: 0 }] };
const check = { id: 8, customer, customerId: 2, seasonId: 1, method: PaymentMethod.Check, dueDate: 123, amount: 50 };
function harness(overrides: Map<unknown, unknown[]> = new Map()) {
  const data = new Map<unknown, unknown[]>([[SeasonEntity, [season]], [CustomerEntity, [customer]], [SupplierEntity, [supplier]], [ProductEntity, [product]], [BoxEntity, [box]], [SaleEntity, []], [PurchaseEntity, []], [PaymentEntity, [check]], ...overrides]);
  const m = { find: jest.fn(async (entity: unknown) => data.get(entity) ?? []) };
  return { resolver: new BusinessActionCandidateResolver(m as unknown as EntityManager), m };
}
const source = (verb: string, c: ActionCandidate) => [verb, c.target?.evidence, ...c.fields.map(f => f.evidence)].filter(Boolean).join(' ');
async function run(c: ActionCandidate, verb: string, overrides?: Map<unknown, unknown[]>) { const { resolver } = harness(overrides); return resolver.resolve(c, source(verb, c), ctx); }

describe('business ID-free semantic resolver', () => {
  it('records explicit payment method, amount and full calendar date, with no defaults', async () => {
    const c: ActionCandidate = { kind: 'payment.customer', fields: [f('customer', 'לקוח דמה'), f('method', 'cash', 'מזומן'), f('amount', 50, '50 שקלים'), f('paidAt', '2026-11-21')] };
    expect(await run(c, 'רשום תשלום')).toEqual([{ kind: 'payment.customer', input: { seasonId: 1, customerId: 2, method: 'cash', amount: 50, paidAt: Date.UTC(2026,10,21) } }]);
    for (const key of ['customer', 'method', 'amount', 'paidAt']) expect(await run({ ...c, fields: c.fields.filter(f => f.path !== key) }, 'רשום תשלום')).toBeNull();
    expect(await run({ ...c, fields: c.fields.map(v => v.path === 'amount' ? f('amount', 50, '50 קרטונים') : v) }, 'רשום תשלום')).toBeNull();
    expect(await run({ ...c, fields: c.fields.map(v => v.path === 'paidAt' ? f('paidAt', '2026-02-30') : v) }, 'רשום תשלום')).toBeNull();
    expect(await run(c, 'בטל תשלום')).toBeNull();
  });
  it('resolves supplier checks only with one owned pending check per literal party label', async () => {
    const c: ActionCandidate = { kind: 'check.redeem', target: { label: 'לקוח דמה', evidence: 'לקוח דמה' }, fields: [] };
    expect(await run(c, 'סמן צק כנפרע')).toEqual([{ kind: 'check.redeem', targetId: 8 }]);
    expect(await run(c, 'סמן צק כנפרע', new Map([[PaymentEntity, [check, { ...check, id: 9 }]]]))).toBeNull();
  });
  it.each(['order.cancel', 'order.activate', 'order.pickup'] as const)('binds %s to one actual order group, never model IDs', async kind => {
    const c: ActionCandidate = { kind, target: { label: 'לקוח דמה', evidence: 'לקוח דמה' }, fields: [] };
    const verb = kind === 'order.cancel' ? 'בטל הזמנה' : kind === 'order.activate' ? 'הפעל הזמנה' : 'הזמנה נאספה';
    expect(await run(c, verb, new Map([[SaleEntity, [sale]]]))).toEqual([{ kind, targetId: 6 }]);
    expect(await run(c, verb, new Map([[SaleEntity, [sale, { ...sale, id: 9, transactionId: 'other' }]]]))).toBeNull();
    expect(await run(c, verb, new Map([[SaleEntity, [{ ...sale, pickedUp: true }]]]))).toBeNull();
  });
  it.each(['purchase.activate', 'purchase.remove'] as const)('binds %s uniquely to supplier in current season', async kind => {
    const c: ActionCandidate = { kind, target: { label: 'ספק דמה', evidence: 'ספק דמה' }, fields: [] };
    const verb = kind === 'purchase.remove' ? 'מחק רכישה' : 'הפעל רכישה';
    expect(await run(c, verb, new Map([[PurchaseEntity, [purchase]]]))).toEqual([{ kind, targetId: 7 }]);
    expect(await run(c, verb, new Map([[PurchaseEntity, [purchase, { ...purchase, id: 9 }]]]))).toBeNull();
  });
  it('requires purchase status, packaging and cost basis explicitly', async () => {
    const c: ActionCandidate = { kind: 'purchase.create', fields: [f('supplier', 'ספק דמה'), f('type', 'regular', 'רכישה רגילה'), f('status', 'draft', 'טיוטה'), f('lines.0.product', 'מוצר דמה'), f('lines.0.boxCount', 2, '2 קרטונים'), f('lines.0.itemsPerBox', 10, '10 יחידות בארגז'), f('lines.0.boxPrice', 100, '100 לארגז')] };
    expect(await run(c, 'צור רכישה')).toMatchObject([{ kind: 'purchase.create', input: { supplierId: 3, status: 'draft', lines: [{ productId: 4, boxPrice: 100, itemsPerBox: 10, boxCount: 2 }] } }]);
    for (const key of ['status', 'lines.0.boxCount', 'lines.0.itemsPerBox', 'lines.0.boxPrice']) expect(await run({ ...c, fields: c.fields.filter(f => f.path !== key) }, 'צור רכישה')).toBeNull();
  });
  it('hydrates purchase revision and unchanged fields only from owned current record', async () => {
    const c: ActionCandidate = { kind: 'purchase.update', target: { label: 'ספק דמה', evidence: 'ספק דמה' }, fields: [f('status', 'active', 'פעילה')] };
    expect(await run(c, 'עדכן רכישה', new Map([[PurchaseEntity, [purchase]]]))).toMatchObject([{ targetId: 7, input: { expectedRevision: 2, status: 'active', lines: [{ boxCount: 2, unitCost: 4 }] } }]);
    expect(await run(c, 'עדכן רכישה', new Map([[PurchaseEntity, [{ ...purchase, lines: [{ ...purchase.lines[0], arrivedBoxCount: 1 }] }]]]))).toBeNull();
  });
  it('creates order only if carton count selects entire eligible owned box set, never arbitrary subset', async () => {
    const c: ActionCandidate = { kind: 'order.create', fields: [f('customer', 'לקוח דמה'), f('status', 'active', 'פעילה'), f('lines.0.product', 'מוצר דמה'), f('lines.0.cartons', 1, '1 קרטון')] };
    expect(await run(c, 'צור הזמנה')).toMatchObject([{ input: { lines: [{ boxId: 5 }], customerId: 2, mode: 'pre_order' } }]);
    expect(await run(c, 'צור הזמנה', new Map([[BoxEntity, [box, { ...box, id: 10 }]]]))).toBeNull();
    expect(await run(c, 'צור הזמנה', new Map([[SaleEntity, [{ ...sale, id: 20 }]]]))).toBeNull();
  });
  it('updates order using retained exact boxes and server revision', async () => {
    const c: ActionCandidate = { kind: 'order.update', target: { label: 'לקוח דמה', evidence: 'לקוח דמה' }, fields: [f('status', 'draft', 'טיוטה')] };
    expect(await run(c, 'עדכן הזמנה', new Map([[SaleEntity, [sale]]]))).toMatchObject([{ targetId: 6, input: { expectedRevision: 3, lines: [{ boxId: 5 }], status: 'draft' } }]);
  });
  it('keeps explicit owned season closing distinct from current-season default, outside the frozen matrix',async()=>{
    const selected={...season,id:81,name:'Archive North'},selectedBox={...box,id:85,seasonId:81};
    const explicit:ActionCandidate={kind:'season.close',fields:[f('season',selected.name)]};
    const envelope={outcome:'propose' as const,candidates:[explicit]},decoded=parseStrictActionModelCandidates(strictActionWireExample(envelope));
    expect(decoded).toEqual(envelope);if(decoded?.outcome!=='propose')throw Error('expected_proposal');
    const {resolver,m}=harness(new Map<unknown,unknown[]>([[SeasonEntity,[season,selected]],[BoxEntity,[selectedBox]]]));
    expect(await resolver.resolve(decoded.candidates[0],'סגור עונה בשם "Archive North" עבור כל המלאי',ctx)).toEqual([{kind:'season.close',input:{seasonId:81,boxIds:[85]}}]);
    expect(m.find).toHaveBeenCalledWith(BoxEntity,expect.objectContaining({where:expect.objectContaining({userId:11,seasonId:81})}));
    expect(await run(explicit,'סגור עונה כל המלאי')).toBeNull();
    expect(await run({kind:'season.close',fields:[]},'סגור עונה כל המלאי')).toEqual([{kind:'season.close',input:{seasonId:1,boxIds:[5]}}]);
  });
  it('requires explicit ALL inventory closing selection or prior exact server proposal, no guessed subset', async () => {
    const c: ActionCandidate = { kind: 'season.close', fields: [] };
    expect(await run(c, 'סגור עונה')).toBeNull();
    expect(await run(c, 'סגור עונה כל המלאי')).toEqual([{ kind: 'season.close', input: { seasonId: 1, boxIds: [5] } }]);
    const { resolver } = harness();
    expect(await resolver.resolve(c, 'סגור עונה', { ...ctx, previousActions: [{ kind: 'season.close', input: { seasonId: 1, boxIds: [5] } }] })).toEqual([{ kind: 'season.close', input: { seasonId: 1, boxIds: [5] } }]);
  });
  it('supports same-envelope new customer refs in payment without pretending a DB ID exists', async () => {
    const c: ActionCandidate = { kind: 'payment.customer', fields: [f('customer', 'לקוח חדש'), f('method', 'cash', 'מזומן'), f('amount', 50, '50 שקלים'), f('paidAt', '2026-11-21')] };
    const { resolver } = harness();
    expect(await resolver.resolve(c, source('רשום תשלום', c), { ...ctx, resolvedActions: [{ kind: 'customer.create', ref: 'candidate_0', input: { name: 'לקוח חדש' } }] })).toMatchObject([{ input: { customerId: { $ref: 'candidate_0' } } }]);
  });
  it('scopes every repository read to authenticated owner and never writes', async () => {
    const { resolver, m } = harness();
    const c: ActionCandidate = { kind: 'season.close', fields: [] };
    await resolver.resolve(c, 'סגור עונה כל המלאי', ctx);
    for (const call of m.find.mock.calls) expect((call as unknown as [unknown, { where: { userId: number } }])[1].where.userId).toBe(11);
  });
 it.each([['on_spot','במקום'],['on_credit','בהקפה']])('resolves explicit %s only for sale namespace',async(mode,label)=>{
  const c:ActionCandidate={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode',mode,label),f('lines.0.product','מוצר דמה'),f('lines.0.cartons',1,'1 קרטון')]};
  expect(await run(c,'צור מכירה')).toMatchObject([{kind:'sale.create',input:{mode,lines:[{boxId:5}]}}]);
  expect(await run({...c,fields:c.fields.filter(x=>x.path!=='mode')},'צור מכירה')).toBeNull();expect(await run({...c,fields:[...c.fields,f('status','draft','טיוטה')]},'צור מכירה')).toBeNull();
 });
 it('does not mistake credit-card wording for a debt sale',async()=>{const c:ActionCandidate={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_credit','באשראי'),f('lines.0.product','מוצר דמה'),f('lines.0.cartons',1,'1 קרטון')]};expect(await run(c,'צור מכירה')).toBeNull();});
});

describe('audited conditional purchase requirements preserve canonical checks',()=>{
 const c:ActionCandidate={kind:'purchase.create',fields:[f('supplier','ספק דמה'),f('type','consignment','קונסיגנציה'),f('status','draft','טיוטה'),f('consignmentPercent',25,'25 אחוז'),f('lines.0.product','מוצר דמה'),f('lines.0.boxCount',2,'2 קרטונים'),f('lines.0.itemsPerBox',10,'10 יחידות בארגז')]};
 it('accepts consignment with percentage and no cost, never requests or invents a price',async()=>{expect(await run(c,'צור רכישה')).toMatchObject([{input:{type:'consignment',consignmentPercent:25,lines:[{productId:4,boxCount:2,itemsPerBox:10}]}}]);});
 it.each(['consignmentPercent','status','lines.0.boxCount','lines.0.itemsPerBox'])('still rejects missing %s',async path=>{expect(await run({...c,fields:c.fields.filter(f=>f.path!==path)},'צור רכישה')).toBeNull();});
 it.each(['unitCost','boxPrice'])('forbids consignment %s even when explicitly supplied',async path=>{expect(await run({...c,fields:[...c.fields,f('lines.0.'+path,10,path==='unitCost'?'10 ליחידה':'10 לארגז')]},'צור רכישה')).toBeNull();});
 it.each([0,101])('rejects out-of-range percentage %s',async value=>{expect(await run({...c,fields:c.fields.map(x=>x.path==='consignmentPercent'?f('consignmentPercent',value,value+' אחוז'):x)},'צור רכישה')).toBeNull();});
 it('inherits complete consignment lines on owned updates, but does not fill partial supplied lines',async()=>{
  const consignment={...purchase,type:GoodsType.Consignment,consignmentPercent:25,lines:[{productId:4,product,boxCount:2,itemsPerBox:10,arrivedBoxCount:0}]},overrides=new Map([[PurchaseEntity,[consignment]]]);const update:ActionCandidate={kind:'purchase.update',target:{label:'ספק דמה',evidence:'ספק דמה'},fields:[f('status','active','פעילה')]};
  expect(await run(update,'עדכן רכישה',overrides)).toMatchObject([{input:{type:'consignment',consignmentPercent:25,status:'active',lines:[{productId:4,boxCount:2,itemsPerBox:10}]}}]);
  expect(await run({...update,fields:[...update.fields,f('lines.0.product','מוצר דמה'),f('lines.0.boxCount',3,'3 קרטונים')]},'עדכן רכישה',overrides)).toBeNull();
 });
 it.each(['payment.customer','payment.supplier'] as const)('accepts %s check without inventing an optional dueDate',async kind=>{const c:ActionCandidate={kind,fields:[f(kind==='payment.customer'?'customer':'supplier',kind==='payment.customer'?'לקוח דמה':'ספק דמה'),f('method','check','שיק'),f('amount',50,'50 שקלים'),f('paidAt','2026-11-21')]};const result=await run(c,'רשום תשלום');expect(result).toHaveLength(1);expect(result![0].input).not.toHaveProperty('dueDate');});
});

it('does not silently discard an explicit consignment percentage on a regular purchase',async()=>{
 const c:ActionCandidate={kind:'purchase.create',fields:[f('supplier','ספק דמה'),f('type','regular','רכישה רגילה'),f('status','draft','טיוטה'),f('consignmentPercent',25,'25 אחוז'),f('lines.0.product','מוצר דמה'),f('lines.0.boxCount',2,'2 קרטונים'),f('lines.0.itemsPerBox',10,'10 יחידות בארגז'),f('lines.0.boxPrice',100,'100 לארגז')]};expect(await run(c,'צור רכישה')).toBeNull();
});

it('also rejects a supplied percentage on an owned regular purchase update',async()=>{
 const c:ActionCandidate={kind:'purchase.update',target:{label:'ספק דמה',evidence:'ספק דמה'},fields:[f('consignmentPercent',25,'25 אחוז')]};expect(await run(c,'עדכן רכישה',new Map([[PurchaseEntity,[purchase]]]))).toBeNull();
});

it.each(['unitCost','boxPrice'])('never drops a string-valued forbidden consignment %s',async path=>{
 const c:ActionCandidate={kind:'purchase.create',fields:[f('supplier','ספק דמה'),f('type','consignment','קונסיגנציה'),f('status','draft','טיוטה'),f('consignmentPercent',25,'25 אחוז'),f('lines.0.product','מוצר דמה'),f('lines.0.boxCount',2,'2 קרטונים'),f('lines.0.itemsPerBox',10,'10 יחידות בארגז'),f('lines.0.'+path,'100',path==='unitCost'?'100 ליחידה':'100 לארגז')]};expect(await run(c,'צור רכישה')).toBeNull();
});
it('does not replace an explicitly invalid season or supplier field with current owned data',async()=>{
 const c:ActionCandidate={kind:'purchase.update',target:{label:'ספק דמה',evidence:'ספק דמה'},fields:[f('status','active','פעילה')]};for(const path of ['season','supplier'])expect(await run({...c,fields:[...c.fields,f(path,1,'1')]},'עדכן רכישה',new Map([[PurchaseEntity,[purchase]]]))).toBeNull();
});
