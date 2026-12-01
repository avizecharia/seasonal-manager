import {MECHANICAL_FORMAT,MECHANICAL_SYSTEM,MECHANICAL_SCHEMA,parseMechanicalActionModelCandidates,mechanicalActionModelRequest} from './AssistantAction.mechanical-wire';
import {strictModelFixture} from '../../tests/strict-action-model.fixture';
import {COMPACT_STRICT_FORMAT,COMPACT_STRICT_SYSTEM,COMPACT_STRICT_SCHEMA,COMPACT_CLARIFY_PAIRS,parseStrictActionModelCandidates,strictActionModelRequest} from './AssistantAction.strict-wire';
import {promptTokenBound} from '../Helpers/GroqAssistant.engine';
import { GoodsType, OrderStatus, PurchaseStatus, SaleMode, createSaleSchema } from '@seasonal-manager/shared-types';
import { customerDraftActions, supplierDraftActions, orderManifestActions, purchaseManifestActions } from './AssistantAction.bridge';
import { buildPurchaseManifest } from '../Helpers/Assistant.purchase-manifest';
import { newCustomerProposal } from '../Helpers/Assistant.customer-proposal';
import { newSupplierProposal } from '../Helpers/Assistant.supplier-proposal';
import { parseActionCandidates, parseActionModelCandidates, actionModelCandidateDiagnostic, ACTION_CLARIFICATION_CODES, resolveActionCandidates, actionCandidateDiagnostic, actionWireDiagnostic, ACTION_CANDIDATE_EXAMPLES, actionWireExample, parseActionWire, ACTION_WIRE_SCHEMA, ACTION_STRICT_SYSTEM, ACTION_DIRECT_SYSTEM, ACTION_DIRECT_EXAMPLES, ACTION_WIRE_KIND_CODES, ACTION_WIRE_PATH_CODES } from './AssistantAction.candidate';
import { ManagedActionCandidateInterpreter, ManagedActionScope, ManagedActionChatBridge, actionClarificationReply } from './AssistantAction.interpreter';
import { INTERPRET_EFFORT_SINCE } from '../Helpers/GroqProposal.transport';
import type { TokenLedger } from '../Helpers/Assistant.ledger';

const ctx = { ownerId: 11, conversationId: 8, draftId: 'draft-x', currentSeasonId: 4 };
const propose = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [
  { path: 'customer', value: 'Synthetic Customer', evidence: 'Synthetic Customer' },
  { path: 'amount', value: 50, evidence: '50 shekels' },
] }] };
const text = 'Record payment from Synthetic Customer of 50 shekels';
const now = INTERPRET_EFFORT_SINCE + 10000;
const config = (): ManagedActionScope => ({ enabled: true, site: 'seasonal-manager-dev', campaign: 'general_action_candidates', freeVerified: true, zdrVerified: true, ownerId: 11, since: now - 1000, until: now + 20000, budgetSince: INTERPRET_EFFORT_SINCE, maxCalls: 1, conversations: [8], syntheticPayloads: [JSON.stringify({ message: text })] });
const ledger = (): jest.Mocked<TokenLedger> => ({ reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }), settle: jest.fn().mockResolvedValue(undefined), fail: jest.fn().mockResolvedValue(undefined), block: jest.fn().mockResolvedValue(undefined) });
const response = (candidate: unknown = propose) => ({ ok: true, status: 200, headers: { get: () => null }, body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(strictModelFixture(candidate)) } }] })));c.close();}}), text: async () => JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(strictModelFixture(candidate)) } }] }) });

describe('canonical draft bridges', () => {
  it('maps ready customer/supplier drafts without bypassing readiness or scope', () => {
    // Use the existing pure reducer, never a caller-supplied ready flag.
    const customer = newCustomerProposal(ctx);
    const supplier = newSupplierProposal(ctx);
    expect(() => customerDraftActions(customer, ctx, 0, [])).toThrow();
    expect(() => supplierDraftActions(supplier, ctx, 0, [])).toThrow();
    customer.fields.name = 'Synthetic Customer'; supplier.fields.name = 'Synthetic Supplier';
    expect(customerDraftActions(customer, ctx, 0, [])).toEqual([{ kind: 'customer.create', input: { name: 'Synthetic Customer' } }]);
    expect(supplierDraftActions(supplier, ctx, 0, [])).toEqual([{ kind: 'supplier.create', input: { name: 'Synthetic Supplier' } }]);
    expect(() => customerDraftActions(customer, { ...ctx, ownerId: 12 }, 0, [])).toThrow();
    expect(() => supplierDraftActions(supplier, ctx, 1, [])).toThrow();
  });
  it('maps exact preflight box IDs, never product IDs or arbitrary stock allocation', () => {
    const manifest: import('../Service/Proposal.preflight').PreflightManifest = { version: 1 as const, ...ctx, revision: 2, season: { id: 4, name: 'Synthetic Season' }, customer: { id: 3, name: 'Synthetic Customer' }, choice: { mode: SaleMode.PreOrder, status: OrderStatus.Active }, lines: [{ productId: 99, product: 'Synthetic Product', supplierId: 2, supplier: 'Synthetic Supplier', grade: '', boxIds: [10, 11], cartons: 2, unitsPerCarton: 7, units: 14, unitPrice: 3, total: 42 }], total: 42, fingerprint: 'server-owned', effect: 'reserve_stock' as const };
    expect(orderManifestActions(manifest, ctx, 2)[0].input?.['lines']).toEqual([{ boxId: 10, overridePrice: 3 }, { boxId: 11, overridePrice: 3 }]);
    expect(() => orderManifestActions({ ...manifest, ownerId: 12 }, ctx, 2)).toThrow();
    expect(() => orderManifestActions({ ...manifest, lines: [{ ...manifest.lines[0], boxIds: [10, 10] }] }, ctx, 2)).toThrow();
  });
  it('preserves explicit purchase status and box pricing, with supplier creation in same proposal', () => {
    const manifest = buildPurchaseManifest({ ...ctx, revision: 0, season: { id: 4, name: 'Synthetic Season' }, supplier: { id: 2, name: 'Synthetic Supplier' }, newSupplier: null, type: GoodsType.Regular, status: PurchaseStatus.Draft, consignmentPercent: null, lines: [{ productId: 6, product: 'Synthetic Product', boxCount: 3, itemsPerBox: 97, unitCost: null, boxPriceCents: 10000 }] });
    const actions = purchaseManifestActions(manifest, ctx, 0);
    expect(actions[0].input).toMatchObject({ status: 'draft', lines: [{ boxCount: 3, itemsPerBox: 97, boxPrice: 100 }] });
    expect(() => purchaseManifestActions({ ...manifest, fingerprint: 'tampered' }, ctx, 0)).toThrow();
    const nested = buildPurchaseManifest({ ...manifest, supplier: null, newSupplier: { name: 'New Synthetic Supplier' } });
    expect(purchaseManifestActions(nested, ctx, 0)).toMatchObject([{ kind: 'supplier.create', ref: 'purchase_supplier_8_0' }, { kind: 'purchase.create', input: { supplierId: { $ref: 'purchase_supplier_8_0' } } }]);
  });
});

describe('strict ID-free general candidates', () => {
  it('accepts only bounded exact shapes and refuses IDs, tools, refs, approval and extra fields', () => {
    expect(parseActionCandidates(propose)).toEqual(propose);
    for (const raw of [ { ...propose, approved: true }, { outcome: 'propose', candidates: [{ kind: 'check.redeem', targetId: 3, fields: [] }] }, { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [{ path: 'customerId', value: 3, evidence: '3' }] }] }, { outcome: 'propose', candidates: [{ kind: 'season.close', fields: [], ref: 'a' }] }, { outcome: 'propose', candidates: Array(7).fill(propose.candidates[0]) } ]) expect(parseActionCandidates(raw)).toBeNull();
  });
  it('keeps every prompt example executable by the exact strict decoder',()=>{for(const example of ACTION_CANDIDATE_EXAMPLES)expect(parseActionCandidates(example)).toEqual(example);});
  it('has an independently valid JSON schema with every object closed and every property required',()=>{
   const Ajv=require('ajv');const validator=new Ajv({strict:true}).compile(ACTION_WIRE_SCHEMA);for(const example of ACTION_CANDIDATE_EXAMPLES)expect(validator(actionWireExample(example as any))).toBe(true);
   const visit=(n:any)=>{if(n&&typeof n==='object'){if(n.type==='object'){expect(n.additionalProperties).toBe(false);expect([...n.required].sort()).toEqual(Object.keys(n.properties).sort());}for(const v of Object.values(n))if(Array.isArray(v))v.forEach(visit);else if(v&&typeof v==='object')visit(v);}};visit(ACTION_WIRE_SCHEMA);
  });
  it('uses only the provider-documented strict subset, with no root union or conditional keywords',()=>{
   const allowed=new Set(['type','properties','required','additionalProperties','enum','items','anyOf']);
   const check=(n:any)=>{for(const k of Object.keys(n))expect(allowed.has(k)).toBe(true);if(n.properties)Object.values(n.properties).forEach(check);if(n.items)check(n.items);if(n.anyOf)n.anyOf.forEach(check);};check(ACTION_WIRE_SCHEMA);expect(ACTION_WIRE_SCHEMA.type).toBe('object');
  });
  it('roundtrips strict wire examples but rejects null/type/enum/extra/cross-outcome laundering',()=>{
   for(const e of ACTION_CANDIDATE_EXAMPLES){const wire=actionWireExample(e as any);expect(parseActionWire(wire)).toEqual(e);}
   for(const raw of [
    {outcome:'clarify',reason:null,candidates:[]},
    {outcome:'clarify',reason:'unsupported',candidates:[{kind:'customer.create',target:null,fields:[]}]},
    {outcome:'propose',reason:'missing',candidates:[]},
    {outcome:'propose',reason:null,candidates:[{kind:'customer.update',target:null,fields:[]}]},
    {outcome:'propose',reason:null,candidates:[{kind:'customer.create',target:{label:'Wrong',evidence:'Wrong'},fields:[]}]},
    {outcome:'propose',reason:null,candidates:[{kind:'customer.create',target:null,fields:[],approved:true}]},
    {outcome:'propose',reason:null,candidates:[{kind:'customer.create',target:null,fields:[{path:'name',value:{id:1},evidence:'1'}]}]},
   ])expect(parseActionWire(raw)).toBeNull();
  });
  it('reports only static structural diagnostics, never untrusted keys or values',()=>{
    const secret='PRIVATE_SENTINEL_NOT_FOR_LOGS';const bad={outcome:'propose',candidates:[{kind:'customer.create',target:null,fields:{[secret]:secret},[secret]:secret}]};
    const diag=actionCandidateDiagnostic(bad);expect(diag?.stage).toBe('schema');expect(JSON.stringify(diag)).not.toContain(secret);expect(JSON.stringify(diag)).not.toContain('null');expect(parseActionCandidates(bad)).toBeNull();
    expect(actionCandidateDiagnostic({outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'customerId',value:4,evidence:'4'}]}]})).toEqual({stage:'semantic_shape',issues:[{code:'field_not_allowed_for_kind',location:'candidates.[].fields.[].path',kind:'customer.create',fieldPath:'unknown'}],candidateCount:1,fieldCount:1});
  });
  it.each([
    {outcome:'propose',candidates:[{kind:'customer.create',target:null,fields:[]}]},
    {outcome:'propose',candidates:[{kind:'customer.create',fields:{name:'Synthetic'}}]},
    {outcome:'propose',candidates:[{kind:'allowed.kind',fields:[]}]},
    {outcome:'clarify',reason:'missing|ambiguous|unsupported'},
    {outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'Synthetic',evidence:'Synthetic'}],input:{name:'Synthetic'}}]},
  ])('keeps plausible malformed model shapes denied, with sanitized diagnosis',raw=>{expect(parseActionCandidates(raw)).toBeNull();expect(actionCandidateDiagnostic(raw)).not.toBeNull();});
  it('requires literal evidence and a semantic server resolver before any canonical actions exist', async () => {
    const resolver = jest.fn().mockResolvedValue([{ kind: 'payment.customer', input: { customerId: 7, amount: 50 } }]);
    expect(await resolveActionCandidates(propose, text, resolver)).toHaveProperty('actions');
    resolver.mockClear();
    expect(await resolveActionCandidates(propose, 'different text', resolver)).toEqual({ clarification: 'ambiguous' });
    expect(resolver).not.toHaveBeenCalled();
    const wrong = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [{ path: 'amount', value: 500, evidence: '50 shekels' }] }] };
    expect(await resolveActionCandidates(wrong, text, resolver)).toEqual({ clarification: 'ambiguous' });
    expect(resolver).not.toHaveBeenCalled();
  });
  it('rejects an omitted unsupported clause even if the model proposes the understood subset',async()=>{
   const raw={outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'לקוח דמה מעורב',evidence:'לקוח דמה מעורב'}]}]};const resolver=jest.fn().mockResolvedValue([{kind:'customer.create',input:{name:'לקוח דמה מעורב'}}]);for(const separator of [' ; ',' וגם ','\n'])expect(await resolveActionCandidates(raw,'הוסף לקוח בשם לקוח דמה מעורב'+separator+'תעשה לי קפה',resolver)).toEqual({clarification:'unsupported'});expect(resolver).not.toHaveBeenCalled();
  });
  it('drops all proposed actions if a later candidate is unresolved or resolver changes kind', async () => {
    const resolver = jest.fn().mockResolvedValueOnce([{ kind: 'payment.customer' }]).mockResolvedValueOnce(null);
    expect(await resolveActionCandidates({ outcome: 'propose', candidates: [propose.candidates[0], propose.candidates[0]] }, text, resolver)).toEqual({ clarification: 'ambiguous' });
    expect(await resolveActionCandidates(propose, text, async () => [{ kind: 'season.close' }])).toEqual({ clarification: 'ambiguous' });
  });
});

describe('managed generic candidate transport, mock calls only', () => {
  it('is default-deny, with no ledger reservation or network request', async () => {
    const l = ledger(), fetcher = jest.fn();
    const interpreter = new ManagedActionCandidateInterpreter(l, undefined, undefined, undefined, fetcher, () => now);
    await expect(interpreter.interpret({ ownerId: 11, conversationId: 8, text })).rejects.toHaveProperty('code', 'interpretation_disabled');
    expect(fetcher).not.toHaveBeenCalled(); expect(l.reserve).not.toHaveBeenCalled();
  });
  it('uses fixed endpoint/model with custom strict decoder and the original conservative ledger', async () => {
    const l = ledger(), fetcher = jest.fn().mockResolvedValue(response());
    const interpreter = new ManagedActionCandidateInterpreter(l, config, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
    expect(await interpreter.interpret({ ownerId: 11, conversationId: 8, text })).toEqual(propose);
    expect(fetcher).toHaveBeenCalledTimes(1); expect(l.settle).toHaveBeenCalledTimes(1);
    expect(l.reserve.mock.calls[0][2]).toEqual({ sinceMs: INTERPRET_EFFORT_SINCE, maxCalls: 1, campaignId:'general_action_synthetic_v15_20261201' });
    expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error' });expect(JSON.parse(fetcher.mock.calls[0][1].body).response_format).toEqual(MECHANICAL_FORMAT);
    expect(JSON.parse(fetcher.mock.calls[0][1].body).messages[1].content).toBe(JSON.stringify({ message: text }));
  });
  it.each(['calls', 'minute', 'day', 'replay'] as const)('ledger refusal %s means zero network requests and no settle', async reason => {
    const l = ledger(), fetcher = jest.fn(); l.reserve.mockResolvedValue({ ok: false, reason, retryAfterMs: 1000 } as never);
    const interpreter = new ManagedActionCandidateInterpreter(l, config, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
    await expect(interpreter.interpret({ ownerId: 11, conversationId: 8, text })).rejects.toBeDefined();
    expect(l.reserve).toHaveBeenCalledTimes(1); expect(fetcher).not.toHaveBeenCalled(); expect(l.settle).not.toHaveBeenCalled();
  });
  it.each(['owner', 'conversation', 'payload', 'gate', 'paid', 'expiry', 'budget', 'campaign'])('refuses invalid %s scope before any reserve/network', async mode => {
    const c = config(), l = ledger(), fetcher = jest.fn(); let env = { SITE_NAME: 'seasonal-manager-dev' } as NodeJS.ProcessEnv;
    if (mode === 'owner') c.ownerId = 12; if (mode === 'conversation') c.conversations = [9]; if (mode === 'payload') c.syntheticPayloads = [];
    if (mode === 'gate') env = { ...env, ASSISTANT_PURCHASE_INTERPRET_ENABLED: '1' }; if (mode === 'paid') c.freeVerified = false;
    if (mode === 'expiry') c.until = now; if (mode === 'budget') c.budgetSince = now; if (mode === 'campaign') c.campaign = 'purchase' as never;
    const interpreter = new ManagedActionCandidateInterpreter(l, () => c, () => 'mock-key', () => env, fetcher, () => now);
    await expect(interpreter.interpret({ ownerId: 11, conversationId: 8, text })).rejects.toHaveProperty('code', 'interpretation_disabled');
    expect(l.reserve).not.toHaveBeenCalled(); expect(fetcher).not.toHaveBeenCalled();
  });
  it('diagnoses malformed mocked output without logging content or retrying',async()=>{
   const l=ledger(),diagnostic=jest.fn(),fetcher=jest.fn().mockResolvedValue(response({outcome:'propose',candidates:[{kind:'customer.create',target:null,fields:{name:'PRIVATE_PAYLOAD'}}]}));const interpreter=new ManagedActionCandidateInterpreter(l,config,()=> 'mock',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now,9000,diagnostic);
   await expect(interpreter.interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','invalid_candidate');expect(fetcher).toHaveBeenCalledTimes(1);expect(l.fail).toHaveBeenCalledTimes(1);expect(diagnostic).toHaveBeenCalledTimes(1);expect(JSON.stringify(diagnostic.mock.calls)).not.toContain('PRIVATE_PAYLOAD');
  });
  it('rejects mutation of a shared scope object during a mock request', async () => {
    const c = config(), l = ledger();
    const fetcher = jest.fn().mockImplementation(async () => { c.until += 1000; return response(); });
    const interpreter = new ManagedActionCandidateInterpreter(l, () => c, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
    await expect(interpreter.interpret({ ownerId: 11, conversationId: 8, text })).rejects.toHaveProperty('code', 'transport_disabled');
    expect(l.fail).toHaveBeenCalledWith(1); expect(l.settle).not.toHaveBeenCalled();
  });

  it('counts invalid decoder output as failed effort and never retries', async () => {
    const l = ledger(), fetcher = jest.fn().mockResolvedValue(response({ approved: true }));
    const interpreter = new ManagedActionCandidateInterpreter(l, config, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
    await expect(interpreter.interpret({ ownerId: 11, conversationId: 8, text })).rejects.toHaveProperty('code', 'invalid_candidate');
    expect(l.fail).toHaveBeenCalledWith(1); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('exports the core chat slot with pendingText and never writes or claims confirmed save', async () => {
    const l = ledger(), fetcher = jest.fn().mockResolvedValue(response({ outcome: 'clarify', reason: 'missing', reasonCode:'missing_required' }));
    const interpreter = new ManagedActionCandidateInterpreter(l, config, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
    const hook = new ManagedActionChatBridge(interpreter, async () => null);
    expect(await hook.interpret(text, 4, 11, 8)).toMatchObject({ status: 'clarification', pendingText: text });
  });
});

it('keeps complete contract prompt plus longest positive fixtures below the unchanged token cap',()=>{
 for(const message of ['צור רכישה רגילה במצב טיוטה מספק בשם "מטעי הגליל" עבור מוצר בשם "לולב", 2 קרטונים, 10 יחידות בארגז, מחיר 100 לארגז','צור מכירה בהקפה ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון']){
 const bound=promptTokenBound([{content:ACTION_STRICT_SYSTEM},{content:JSON.stringify({message})},{content:JSON.stringify({type:'json_schema',json_schema:{name:'seasonal_action_candidates',strict:true,schema:ACTION_WIRE_SCHEMA}})}]);expect(bound).toBeLessThanOrEqual(4800);expect(bound+700).toBeLessThanOrEqual(5500);
 }
});

describe('compact tagged contract binds kind and legal fields before model output',()=>{
 const code=(kind:string)=>Object.entries(ACTION_WIRE_KIND_CODES).find(([,k])=>k===kind)![0];
 const pathCode=(path:string)=>Object.entries(ACTION_WIRE_PATH_CODES).find(([,p])=>p===path)![0];
 const canonical=()=>({outcome:'propose' as const,candidates:[{kind:'sale.create' as const,fields:[{path:'customer',value:'PRIVATE_NAME',evidence:'PRIVATE_NAME'},{path:'mode',value:'on_spot',evidence:'במקום'},{path:'lines.0.product',value:'PRIVATE_PRODUCT',evidence:'PRIVATE_PRODUCT'},{path:'lines.0.cartons',value:1,evidence:'1 קרטון'}]}]});
 const validate=(w:unknown)=>new(require('ajv'))({strict:false}).validate(ACTION_WIRE_SCHEMA,w);
 it('roundtrips exact current literals and canonical line paths',()=>{const c=canonical(),w=actionWireExample(c);expect(validate(w)).toBe(true);expect(parseActionWire(w)).toEqual(c);expect(actionWireDiagnostic(w)).toBeNull();});
 it.each(['status','target','PRIVATE_KEY'])('sale forbidden %s cannot be generated under provider schema',(path)=>{const w=actionWireExample(canonical());w.candidates[0].fields.push({tag:code('sale.create')+':'+path,line:null,value:'PRIVATE_VALUE',evidence:'PRIVATE_VALUE'});expect(validate(w)).toBe(false);expect(parseActionWire(w)).toBeNull();expect(JSON.stringify(actionWireDiagnostic(w))).not.toMatch(/PRIVATE/);});
 it.each([null,0,1,19])('provider schema binds line indexes, including %s',index=>{
  const w=actionWireExample(canonical());w.candidates[0].fields[0].line=index;expect(validate(w)).toBe(index===null);
  const line=actionWireExample(canonical());line.candidates[0].fields[2].line=index;expect(validate(line)).toBe(index!==null);
 });
 it('all26 kind fixtures roundtrip under same schema, no one-kind projection',()=>{
  for(const kind of Object.values(ACTION_WIRE_KIND_CODES)){
   const create=kind.endsWith('.create'),payment=kind.startsWith('payment.');
   const path=kind.startsWith('customer.')||kind.startsWith('supplier.')||kind.startsWith('product.')?'name':kind.startsWith('purchase.')||kind==='payment.supplier'?'supplier':'customer';
   const c={outcome:'propose' as const,candidates:[{kind,...(!create&&!payment&&kind!=='season.close'?{target:{label:'Synthetic Name',evidence:'Synthetic Name'}}:{}),fields:create||payment?[{path,value:'Synthetic Name',evidence:'Synthetic Name'}]:[]}]};
   const w=actionWireExample(c);expect(validate(w)).toBe(true);expect(parseActionWire(w)).toEqual(c);expect(parseActionCandidates(c)).toEqual(c);
  }
 });
 it('keeps multi-kind supported groups, rejects mixed-kind tags inside one candidate',()=>{
  const c={outcome:'propose' as const,candidates:[{kind:'supplier.create' as const,fields:[{path:'name',value:'Synthetic Supplier',evidence:'Synthetic Supplier'}]},{kind:'product.create' as const,fields:[{path:'name',value:'Synthetic Product',evidence:'Synthetic Product'},{path:'supplier',value:'Synthetic Supplier',evidence:'Synthetic Supplier'}]}]};
  const w=actionWireExample(c);expect(parseActionWire(w)).toEqual(c);w.candidates[0].fields.push(w.candidates[1].fields[0]);expect(parseActionWire(w)).toBeNull();expect(actionWireDiagnostic(w)?.issues[0].code).toBe('mixed_kind_tags_within_candidate');
 });
 it.each([
  ['propose_has_reason',(w:any)=>{w.reason='missing';}],
  ['propose_empty_candidates',(w:any)=>{w.candidates=[];}],
  ['line_index_missing',(w:any)=>{w.candidates[0].fields[2].line=null;}],
  ['unexpected_line_index',(w:any)=>{w.candidates[0].fields[0].line=1;}],
  ['numeric_target',(w:any)=>{w.candidates=[{fields:[{tag:code('check.redeem')+pathCode('target'),line:null,value:'12345',evidence:'PRIVATE_VALUE'}]}];}],
  ['invalid_target_field',(w:any)=>{w.candidates=[{fields:[{tag:code('check.redeem')+pathCode('target'),line:null,value:null,evidence:'PRIVATE_VALUE'}]}];}],
 ])('remaining semantic %s is failclosed and diagnostics remain non-content',(expected,mutate)=>{const w=actionWireExample(canonical());mutate(w);expect(parseActionWire(w)).toBeNull();expect(actionWireDiagnostic(w)?.issues[0].code).toBe(expected);expect(JSON.stringify(actionWireDiagnostic(w))).not.toMatch(/PRIVATE|12345/);});
});

describe('model context matches existing sale defaults, not invented business inputs',()=>{
 it.each(['on_spot','on_credit'])('%s requires no user price, packing, date or status',mode=>{
  const input={seasonId:1,customerId:2,mode,lines:[{boxId:3}]};const result=createSaleSchema.validate(input,{convert:false,allowUnknown:false});expect(result.error).toBeUndefined();expect(result.value).toEqual(input);
  expect(createSaleSchema.validate({...input,status:'active'},{convert:false,allowUnknown:false}).error).toBeDefined();
 });
 it('informs the model about server defaults without supplying database values',()=>{
  for(const part of ['No database is sent','server checks existence/ownership/stock','NOT missing input','Never emit inferred defaults','on_spot(במקום)','on_credit(בהקפה)','consignment:consignmentPercent,NO cost'])expect(ACTION_STRICT_SYSTEM).toContain(part);
  expect(ACTION_STRICT_SYSTEM).not.toContain('2250');expect(ACTION_STRICT_SYSTEM).not.toContain('50 units');
 });
});

describe('compact path budget boundaries do not truncate or call on refusal',()=>{
 const bound=(message:string)=>promptTokenBound([{content:MECHANICAL_SYSTEM},{content:JSON.stringify({message})},{content:JSON.stringify(MECHANICAL_FORMAT)}]);
 it('has a bijective alphabetic path legend and retains all 26 action kinds',()=>{
  const codes=Object.keys(ACTION_WIRE_PATH_CODES),paths=Object.values(ACTION_WIRE_PATH_CODES);expect(new Set(paths).size).toBe(paths.length);expect(codes.every(c=>/^[a-zA-Z]$/.test(c))).toBe(true);expect(Object.keys(ACTION_WIRE_KIND_CODES)).toHaveLength(26);
 });
 it.each(['א','a','😀','"','\\'])('checks exact serialized UTF-8 cost for %s without truncation',async(char)=>{
  let length=0;while(char.repeat(length+1).length<=800&&bound(char.repeat(length+1))<=5000)length++;
  const message=char.repeat(length),l=ledger(),fetcher=jest.fn().mockResolvedValue(response({outcome:'clarify',reason:'missing',reasonCode:'missing_required'}));
  const scope=()=>({...config(),syntheticPayloads:[JSON.stringify({message})]});const engine=new ManagedActionCandidateInterpreter(l,scope,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);
  await expect(engine.interpret({ownerId:11,conversationId:8,text:message})).resolves.toMatchObject({outcome:'clarify'});expect(JSON.parse((fetcher.mock.calls as any)[0][1].body).messages[1].content).toBe(JSON.stringify({message}));
  const tooLong=char.repeat(length+1),l2=ledger(),fetcher2=jest.fn();const engine2=new ManagedActionCandidateInterpreter(l2,()=>({...config(),syntheticPayloads:[JSON.stringify({message:tooLong})]}),()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher2,()=>now);
  await expect(engine2.interpret({ownerId:11,conversationId:8,text:tooLong})).rejects.toHaveProperty('code',tooLong.length>800?'invalid_message':'prompt_limit');expect(fetcher2).not.toHaveBeenCalled();expect(l2.reserve).not.toHaveBeenCalled();
 });
});

it('active direct contract keeps all kinds, defaults and failclosed incomplete output',async()=>{
 for(const kind of Object.values(ACTION_WIRE_KIND_CODES))expect(ACTION_DIRECT_SYSTEM).toContain(kind);
 for(const phrase of ['All clauses or whole clarify','No database is sent','ownership/stock','NOT missing input','Never emit inferred defaults','on_spot(במקום)','on_credit(בהקפה)','consignment:consignmentPercent,NO cost'])expect(ACTION_DIRECT_SYSTEM).toContain(phrase);
 const l=ledger(),fetcher=jest.fn().mockResolvedValue({ok:true,status:200,headers:{get:()=>null},body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:'length',message:{content:JSON.stringify(strictModelFixture(propose))}}]})));c.close();}}), text:async()=>JSON.stringify({choices:[{finish_reason:'length',message:{content:JSON.stringify(strictModelFixture(propose))}}]})});const engine=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);
 await expect(engine.interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','response_incomplete');expect(fetcher).toHaveBeenCalledTimes(1);expect(l.fail).toHaveBeenCalledWith(1);expect(l.settle).not.toHaveBeenCalled();
});

describe('non-content union diagnostics reveal child failures without changing acceptance',()=>{
 const base=()=>({outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'PRIVATE_VALUE',evidence:'PRIVATE_VALUE'}]}]});
 it('distinguishes an extra reason from wrong nested field structure',()=>{
  const extra={...base(),reason:null},nested=base();(nested.candidates[0] as any).fields={PRIVATE_KEY:'PRIVATE_VALUE'};
  expect(parseActionCandidates(extra)).toBeNull();expect(actionCandidateDiagnostic(extra)).toEqual({stage:'schema',issues:[{code:'object.unknown',location:'reason'}]});
  expect(parseActionCandidates(nested)).toBeNull();expect(actionCandidateDiagnostic(nested)?.issues).toContainEqual({code:'array.base',location:'candidates.[].fields'});
 });
 it('does not hide valid proposal fields behind irrelevant clarification-branch errors',()=>{
  const value=base();(value.candidates[0].fields[0] as any).value={PRIVATE_KEY:'PRIVATE_VALUE'};const d=actionCandidateDiagnostic(value);expect(d?.issues.every(x=>x.location==='candidates.[].fields.[].value')).toBe(true);expect(JSON.stringify(d)).not.toContain('PRIVATE');expect(parseActionCandidates(value)).toBeNull();
 });
 it('redacts unknown path keys and keeps unknown discriminators diagnostic only',()=>{
  for(const raw of [{...base(),PRIVATE_KEY:'PRIVATE_VALUE'},{outcome:'PRIVATE_VALUE',PRIVATE_KEY:'PRIVATE_VALUE'},null,[]]){expect(parseActionCandidates(raw)).toBeNull();const d=actionCandidateDiagnostic(raw);expect(d?.issues.length).toBeGreaterThan(0);expect(d!.issues.length).toBeLessThanOrEqual(12);expect(JSON.stringify(d)).not.toContain('PRIVATE');}
 });
 it('still accepts exactly the checkpoint valid examples and rejects null-target laundering',()=>{
  for(const example of ACTION_CANDIDATE_EXAMPLES)expect(parseActionCandidates(example)).toEqual(example);const value=base();(value.candidates[0] as any).target=null;expect(parseActionCandidates(value)).toBeNull();expect(actionCandidateDiagnostic(value)?.issues).toContainEqual({code:'object.base',location:'candidates.[].target'});
 });
});

describe('direct contract explicit examples match unchanged acceptance',()=>{
 it('all complete examples are accepted unchanged; no nullable padding',()=>{for(const example of ACTION_DIRECT_EXAMPLES){expect(parseActionModelCandidates(example)).toEqual(example);if(example.outcome==='propose')expect(actionCandidateDiagnostic(example)).toBeNull();}for(const part of ['ONLY outcome,candidates','ONLY outcome,reason','Omit absent keys','fields is an array','never target:null','never object/array'])expect(ACTION_DIRECT_SYSTEM).toContain(part);});
 it('keeps 800 Hebrew letters within unchanged budget even with full examples',()=>{const bound=promptTokenBound([{content:ACTION_DIRECT_SYSTEM},{content:JSON.stringify({message:'א'.repeat(800)})},{content:JSON.stringify({type:'json_object'})}]);expect(bound).toBeLessThanOrEqual(4800);expect(bound+700).toBeLessThanOrEqual(5500);});
 it.each([
  (v:any)=>{v.reason=null;},(v:any)=>{v.candidates[0].target=null;},(v:any)=>{v.candidates[0].fields={name:'PRIVATE'};},(v:any)=>{v.candidates[0].fields[0].value={PRIVATE:'PRIVATE'};},(v:any)=>{v.candidates[0].fields[0].evidence=null;},(v:any)=>{v.candidates[0].fields[0].extra='PRIVATE';},
 ])('rejects malformed shape %# without widening acceptance',mutate=>{const v=JSON.parse(JSON.stringify(ACTION_DIRECT_EXAMPLES[0]));mutate(v);expect(parseActionCandidates(v)).toBeNull();expect(JSON.stringify(actionCandidateDiagnostic(v))).not.toContain('PRIVATE');});
});

it('keeps illustrative example literals disjoint from frozen financial payloads',()=>{
 const fixtures=['צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון','צור מכירה בהקפה ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון','סמן צק של "לקוח דמה" כנפרע','סגור עונה כל המלאי','צור רכישה רגילה במצב טיוטה מספק בשם "מטעי הגליל" עבור מוצר בשם "לולב", 2 קרטונים, 10 יחידות בארגז, מחיר 100 לארגז','צור ספק בשם "ספק דמה חדש"; צור מוצר בשם "מוצר דמה חדש" מספק בשם "ספק דמה חדש" במחיר בסיס 45','צור לקוח בשם "לקוח דמה חדש"; שלח הודעת וואטסאפ ללקוח','צור מכירה באשראי ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון'];
 for(const e of ACTION_DIRECT_EXAMPLES){expect(parseActionModelCandidates(e)).toEqual(e);if(e.outcome==='propose')for(const c of e.candidates){for(const evidence of [...c.fields.map(f=>f.evidence),...(c.target?[c.target.evidence]:[])])for(const text of fixtures)expect(text).not.toContain(evidence);}}
});

describe('bounded model-asserted clarification metadata and honest recovery',()=>{
 it('validates only static codes and matching reasons, never broadens proposal acceptance',()=>{
  for(const reasonCode of ACTION_CLARIFICATION_CODES){const reason=reasonCode==='missing_required'?'missing':reasonCode==='unsupported_clause'?'unsupported':'ambiguous';const raw={outcome:'clarify',reason,reasonCode};expect(parseActionModelCandidates(raw)).toEqual(raw);expect(parseActionCandidates(raw)).toBeNull();}
  for(const reasonCode of ['PRIVATE_CONTENT','ambiguous_name extra',null,{},['ambiguous_name'],123])expect(parseActionModelCandidates({outcome:'clarify',reason:'ambiguous',reasonCode})).toBeNull();
  expect(parseActionModelCandidates({outcome:'clarify',reason:'missing',reasonCode:'ambiguous_name'})).toBeNull();
  for(const extra of [{reasonCode:'uncertain'},{reason:'ambiguous'},{PRIVATE_KEY:'PRIVATE_VALUE'}])expect(parseActionModelCandidates({...propose,...extra})).toBeNull();
 });
 it.each(['missing','ambiguous','unsupported'] as const)('model %s does not invoke a resolver or claim a verified missing slot',async(reason)=>{
  const l=ledger(),fetcher=jest.fn().mockResolvedValue(response({outcome:'clarify',reason,reasonCode:'uncertain'}));const interpreter=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);const resolver=jest.fn();const hook=new ManagedActionChatBridge(interpreter,resolver);
  const r=await hook.interpret(text,4,11,8,[], 'PRIVATE_PREVIOUS_TEXT');expect(r.actions).toBeUndefined();expect(r.reply).toBe(actionClarificationReply('model',reason));expect(r.reply).toContain('הבקשה המלאה');expect(r.reply).toContain('בלי ההודעות הקודמות');expect(resolver).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);const request=JSON.parse((fetcher.mock.calls as any)[0][1].body);expect(request.messages).toHaveLength(2);expect(request.messages[1].content).toBe(JSON.stringify({message:text}));expect(JSON.stringify(request)).not.toContain('PRIVATE_PREVIOUS_TEXT');expect(l.settle).toHaveBeenCalledTimes(1);
 });
 it('separates domain failure from model refusal and discards a partially resolved group',async()=>{
  const model={enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:[{kind:'customer.create',fields:[{path:'name',value:'Aaaa',evidence:'Aaaa'}]},{kind:'customer.create',fields:[{path:'name',value:'Bbbb',evidence:'Bbbb'}]}]})};const resolver=jest.fn().mockResolvedValueOnce([{kind:'customer.create',input:{name:'Aaaa'}}]).mockResolvedValueOnce(null);const hook=new ManagedActionChatBridge(model as any,resolver);const r=await hook.interpret('צור לקוח Aaaa; צור לקוח Bbbb',4,11,8);expect(r.actions).toBeUndefined();expect(resolver).toHaveBeenCalledTimes(2);expect(r.reply).toBe(actionClarificationReply('domain','ambiguous'));expect(r.reply).not.toContain('המודל ציין');
 });
 it('makes the positive decision rule leave database checks and defaults to server',()=>{for(const phrase of ['If every required field is explicit, propose','names need no existence proof','Leave existence/ownership/stock to server','Never emit inferred defaults'])expect(ACTION_DIRECT_SYSTEM).toContain(phrase);});
});

describe('model clarification observability at the interpreter boundary',()=>{
 it.each(['ambiguous_name','uncertain'] as const)('reports %s to a static metadata sink before bridge discards the envelope',async(reasonCode)=>{
  const l=ledger(),fetcher=jest.fn().mockResolvedValue(response({outcome:'clarify',reason:'ambiguous',...(reasonCode?{reasonCode}:{})})),sink=jest.fn(),invalid=jest.fn();const engine=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now,9000,invalid,sink);const resolver=jest.fn();const hook=new ManagedActionChatBridge(engine,resolver);const r=await hook.interpret(text,4,11,8,[], 'PRIVATE_HISTORY');expect(r.actions).toBeUndefined();expect(sink).toHaveBeenCalledTimes(1);expect(sink).toHaveBeenCalledWith({stage:'model_asserted_clarification',reason:'ambiguous',reasonCode:reasonCode??'not_provided'});expect(invalid).not.toHaveBeenCalled();expect(resolver).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);expect(JSON.stringify(sink.mock.calls)).not.toMatch(/PRIVATE|Record|payment/);
 });
 it.each([
  [{outcome:'clarify',reason:'missing',reasonCode:'ambiguous_name'},'reason_code_category_mismatch'],
  [{outcome:'clarify',reason:'ambiguous',reasonCode:'PRIVATE_CONTENT'},'invalid_reason_code'],
  [{...propose,reasonCode:'uncertain'},'unexpected_reason_code'],
 ] as const)('rejects metadata inconsistency with fixed diagnosis %#',async(raw,code)=>{
  expect(actionModelCandidateDiagnostic(raw)).toEqual({stage:'semantic_shape',issues:[{code,location:'reasonCode'}]});expect(JSON.stringify(actionModelCandidateDiagnostic(raw))).not.toContain('PRIVATE');const l=ledger(),fetcher=jest.fn().mockResolvedValue(response(raw)),sink=jest.fn(),invalid=jest.fn();const engine=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now,9000,invalid,sink);await expect(engine.interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','invalid_candidate');expect(invalid).toHaveBeenCalledWith(raw.outcome==='clarify'?{stage:'semantic_shape',issues:[{code,location:'$.c'}]}:{stage:'wire_normalization',issues:[{code:'any.required',location:'$.a'},{code:'any.required',location:'$.c'},{code:'object.unknown',location:'$.?'}]});expect(sink).not.toHaveBeenCalled();expect(l.fail).toHaveBeenCalledWith(1);expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('a sink failure cannot turn clarification into retry or proposal',async()=>{
  const l=ledger(),fetcher=jest.fn().mockResolvedValue(response({outcome:'clarify',reason:'ambiguous',reasonCode:'uncertain'}));const engine=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now,9000,undefined,()=>{throw Error('sink_failed');});await expect(engine.interpret({ownerId:11,conversationId:8,text})).resolves.toEqual({outcome:'clarify',reason:'ambiguous',reasonCode:'uncertain'});expect(fetcher).toHaveBeenCalledTimes(1);expect(l.fail).not.toHaveBeenCalled();
 });
});

it('preserves the actual isolation-D failure: valid model sale subset cannot become a partial review',async()=>{
 const userText='Create a sale במקום for the customer named "לקוח דמה" for the product named "לולב", 1 קרטון; send a WhatsApp message to that customer';
 const subset={outcome:'propose',candidates:[{kind:'sale.create',fields:[{path:'customer',value:'לקוח דמה',evidence:'לקוח דמה'},{path:'mode',value:'on_spot',evidence:'במקום'},{path:'lines.0.product',value:'לולב',evidence:'לולב'},{path:'lines.0.cartons',value:1,evidence:'1 קרטון'}]}]};
 expect(parseActionModelCandidates(subset)).toEqual(subset);const resolve=jest.fn();expect(await resolveActionCandidates(subset,userText,resolve)).toEqual({clarification:'ambiguous'});expect(resolve).not.toHaveBeenCalled();
 const l=ledger(),fetcher=jest.fn().mockResolvedValue(response(subset)),scope=()=>({...config(),syntheticPayloads:[JSON.stringify({message:userText})]});const model=new ManagedActionCandidateInterpreter(l,scope,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);const bridge=new ManagedActionChatBridge(model,resolve);const out=await bridge.interpret(userText,4,11,8);expect(out.actions).toBeUndefined();expect(out.reply).toBe(actionClarificationReply('domain','ambiguous'));expect(resolve).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);expect(l.settle).toHaveBeenCalledTimes(1);
});

it('withholds the whole Hebrew request when the model omits an unsupported clause',async()=>{
 const message='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון; שלח הודעת וואטסאפ ללקוח';const subset={outcome:'propose',candidates:[{kind:'sale.create',fields:[{path:'customer',value:'לקוח דמה',evidence:'לקוח דמה'},{path:'mode',value:'on_spot',evidence:'במקום'},{path:'lines.0.product',value:'לולב',evidence:'לולב'},{path:'lines.0.cartons',value:1,evidence:'1 קרטון'}]}]};const resolve=jest.fn();expect(await resolveActionCandidates(subset,message,resolve)).toEqual({clarification:'unsupported'});expect(resolve).not.toHaveBeenCalled();
});

describe('future-only provider usage accounting',()=>{
 const withUsage=(usage:any,finish='stop',content:any={outcome:'clarify',reason:'missing',reasonCode:'missing_required'})=>({ok:true,status:200,headers:{get:()=>null},body: new ReadableStream<Uint8Array>({start(c){c.enqueue(Buffer.from(JSON.stringify({choices:[{finish_reason:finish,message:{content:JSON.stringify(strictModelFixture(content))}}],usage})));c.close();}}), text:async()=>JSON.stringify({choices:[{finish_reason:finish,message:{content:JSON.stringify(strictModelFixture(content))}}],usage})});
 it('settles a complete valid response to reliable usage without reasoning double-counting',async()=>{const l=ledger(),fetcher=jest.fn().mockResolvedValue(withUsage({prompt_tokens:385,completion_tokens:363,total_tokens:748,completion_tokens_details:{reasoning_tokens:259}}));const m=new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);await m.interpret({ownerId:11,conversationId:8,text});expect(l.settle).toHaveBeenCalledWith(1,748);expect(l.fail).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);});
 it.each([undefined,{}, {prompt_tokens:'385',completion_tokens:100,total_tokens:485},{prompt_tokens:385,completion_tokens:100,total_tokens:999},{prompt_tokens:-1,completion_tokens:100,total_tokens:99},{prompt_tokens:0,completion_tokens:0,total_tokens:0}])('retains reservation on absent/invalid usage %#',async usage=>{const l=ledger(),fetcher=jest.fn().mockResolvedValue(withUsage(usage));await new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now).interpret({ownerId:11,conversationId:8,text});expect(l.settle.mock.calls[0][1]).toBe(l.reserve.mock.calls[0][0]);});
 it.each(['length','tool_calls'])('does not discount an incomplete %s response',async finish=>{const l=ledger(),fetcher=jest.fn().mockResolvedValue(withUsage({prompt_tokens:385,completion_tokens:100,total_tokens:485},finish));await expect(new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now).interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','response_incomplete');expect(l.settle).not.toHaveBeenCalled();expect(l.fail).toHaveBeenCalledWith(1);});
 it('does not discount invalid model output even with plausible usage',async()=>{const l=ledger(),fetcher=jest.fn().mockResolvedValue(withUsage({prompt_tokens:385,completion_tokens:100,total_tokens:485},'stop',{outcome:'PRIVATE_INVALID'}));await expect(new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now).interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','invalid_candidate');expect(l.settle).not.toHaveBeenCalled();expect(l.fail).toHaveBeenCalledWith(1);});
 it('atomically records larger usage and stops without downgrading it through fail',async()=>{const l={...ledger(),overshoot:jest.fn().mockResolvedValue(undefined)},fetcher=jest.fn().mockResolvedValue(withUsage({prompt_tokens:5000,completion_tokens:500,total_tokens:5500}));await expect(new ManagedActionCandidateInterpreter(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now).interpret({ownerId:11,conversationId:8,text})).rejects.toHaveProperty('code','provider_usage_overshoot');expect(l.overshoot).toHaveBeenCalledWith(1,5500,now+86400000);expect(l.fail).not.toHaveBeenCalled();expect(l.settle).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);});
});

// Appended by the source integration checkpoint. Synthetic and offline only.
describe('integrated strict protocol without canonical or authority relaxation',()=>{
 const validate=new (require('ajv'))({allErrors:true}).compile(MECHANICAL_SCHEMA);
 it('derives all eight clarification pairs from canonical acceptance, preserving every uncertain reason',()=>{expect(COMPACT_CLARIFY_PAIRS).toHaveLength(8);for(const reason of ['missing','ambiguous','unsupported'])expect(COMPACT_CLARIFY_PAIRS).toContain(reason+':uncertain');for(const c of COMPACT_CLARIFY_PAIRS){const [reason,reasonCode]=c.split(':');expect(validate(strictModelFixture({outcome:'clarify',reason,reasonCode}))).toBe(true);expect(parseMechanicalActionModelCandidates(strictModelFixture({outcome:'clarify',reason,reasonCode}))).toEqual({outcome:'clarify',reason,reasonCode});}for(const c of ['missing:ambiguous_name','ambiguous:unsupported_clause','unsupported:missing_required','ambiguous:PRIVATE','missing:uncertain ']){expect(validate({a:[],c})).toBe(false);expect(parseMechanicalActionModelCandidates({a:[],c})).toBeNull();}});
 it.each(Object.values(ACTION_WIRE_KIND_CODES))('retains kind %s and exact canonical payload',kind=>{const targets=new Set(['customer.create','supplier.create','product.create','sale.create','order.create','purchase.create','payment.customer','payment.supplier','season.close']);const canonical:any={outcome:'propose',candidates:[{kind,...(targets.has(kind)?{}:{target:{label:'סינתטי',evidence:'סינתטי'}}),fields:[]}]};const wire=strictModelFixture(canonical);expect(validate(wire)).toBe(true);expect(parseMechanicalActionModelCandidates(wire)).toEqual(canonical);});
 it('keeps canonical legacy metadata acceptance separate from new strict wire requirements',()=>{expect(parseActionModelCandidates({outcome:'clarify',reason:'missing'})).toEqual({outcome:'clarify',reason:'missing'});expect(parseMechanicalActionModelCandidates({r:{}})).toBeNull();expect(parseMechanicalActionModelCandidates({outcome:'clarify',reason:'missing'})).toBeNull();});
 it('preflights the exact immutable outbound body before any ledger reservation or fetch',async()=>{const l=ledger(),fetcher=jest.fn();let body:any;class Checked extends ManagedActionCandidateInterpreter{protected override async beforeAdmission(serialized:string){expect(l.reserve).not.toHaveBeenCalled();body=JSON.parse(serialized);throw Error('synthetic_preflight_refusal');}}const engine=new Checked(l,config,()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);await expect(engine.interpret({ownerId:11,conversationId:8,text})).rejects.toThrow('synthetic_preflight_refusal');expect(l.reserve).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(body).toEqual({...mechanicalActionModelRequest(text),reasoning_effort:'low',stream:false});expect(Object.keys(body).sort()).toEqual(['max_completion_tokens','messages','model','reasoning_effort','response_format','stream','temperature']);});
 it('retains the 800-Hebrew-character interface and the unchanged completion cap',()=>{const request=mechanicalActionModelRequest('א'.repeat(800));const bound=promptTokenBound([...request.messages,{content:JSON.stringify(request.response_format)}]);expect(bound).toBe(4998);expect(bound).toBeLessThanOrEqual(5000);expect(request.max_completion_tokens).toBe(700);});
 it('admits ordinary 800 Hebrew chars but rejects escaped and multibyte over-budget payloads before reserve or fetch',async()=>{
  const request=mechanicalActionModelRequest('א'.repeat(800));
  expect(promptTokenBound([...request.messages,{content:JSON.stringify(request.response_format)}])).toBe(4998);
  for(const text of [String.fromCharCode(1).repeat(800),'漢'.repeat(800)]){
   const l=ledger(),fetcher=jest.fn();const engine=new ManagedActionCandidateInterpreter(l,()=>({...config(),syntheticPayloads:[JSON.stringify({message:text})]}),()=> 'mock-key',()=>({SITE_NAME:'seasonal-manager-dev'}),fetcher,()=>now);
   await expect(engine.interpret({ownerId:11,conversationId:8,text})).rejects.toThrow('prompt_limit');expect(l.reserve).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
  }
 });

});

describe('model result log carries numbers and enums only', () => {
  const withUsage = (candidate: unknown) => { const body = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(strictModelFixture(candidate)) } }], usage: { prompt_tokens: 900, completion_tokens: 120, total_tokens: 1020 } }); return { ok: true, status: 200, headers: { get: () => null }, body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(Buffer.from(body)); c.close(); } }), text: async () => body }; };
  it.each([[{ outcome: 'clarify', reason: 'missing', reasonCode: 'missing_required' }, 'clarify'], [propose, 'propose']])('logs usage and outcome for %j without any submitted text', async (candidate, outcome) => {
    const { Logger } = await import('@nestjs/common');
    const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    try {
      const l = ledger(), fetcher = jest.fn().mockResolvedValue(withUsage(candidate));
      const interpreter = new ManagedActionCandidateInterpreter(l, config, () => 'mock-key', () => ({ SITE_NAME: 'seasonal-manager-dev' }), fetcher, () => now);
      await interpreter.interpret({ ownerId: 11, conversationId: 8, text });
      const e = warn.mock.calls.map(c => c[0] as Record<string, unknown>).find(x => x.event === 'assistant_model_result');
      expect(e).toMatchObject({ outcome, promptTokens: 900, completionTokens: 120, totalTokens: 1020 });
      expect(JSON.stringify(warn.mock.calls)).not.toContain('Synthetic Customer');
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { warn.mockRestore(); }
  });
});
