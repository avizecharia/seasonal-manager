import {existingReferenceRecovery} from './AssistantAction.existing-reference-recovery';
import {ManagedActionChatBridge, ManagedActionCandidateInterpreter} from './AssistantAction.interpreter';
import {BusinessActionCandidateResolver} from './AssistantAction.business-resolver';
import {BoxEntity,CustomerEntity,ProductEntity,SaleEntity,SeasonEntity} from '../../entities/entities';
import type {ActionCandidate,ActionCandidateEnvelope} from './AssistantAction.candidate';
import type {ActionResolverReads} from './AssistantAction.resolver';
const f=(path:string,value:string|number|null,evidence=String(value))=>({path,value,evidence});
const text='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
const sale:ActionCandidate={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
const customer:ActionCandidate={kind:'customer.create',fields:[f('name','לקוח דמה')]};
const product:ActionCandidate={kind:'product.create',fields:[f('name','לולב')]};
const envelope=(candidates=[customer,product,sale]):ActionCandidateEnvelope=>({outcome:'propose',candidates});
const ctx={ownerId:11,conversationId:8,currentSeasonId:1,previousActions:[]};
function harness(){
 const customers=[{id:2,name:'לקוח דמה',archivedAt:null as number|null}];
 const products=[{id:4,name:'לולב',categoryId:9,supplierId:3,basePrice:12,archivedAt:null as number|null}];
 const seasons=[{id:1,name:'עונת דמה',categoryId:9}];
 const reads:ActionResolverReads={listCustomers:jest.fn(async()=>customers),listProducts:jest.fn(async()=>products),listSuppliers:jest.fn(async()=>[]),listSeasons:jest.fn(async()=>seasons)};
 const box={id:5,productId:4,seasonId:1,itemCount:10,product:products[0],goodsReceipt:{type:'regular'}};
 const data=new Map<unknown,unknown[]>([[CustomerEntity,customers],[ProductEntity,products],[SeasonEntity,seasons],[BoxEntity,[box]],[SaleEntity,[]]]);
 const find=jest.fn(async(entity:unknown,_options?:unknown)=>data.get(entity)??[]);
 const resolver=new BusinessActionCandidateResolver({find} as any);
 const interpret=jest.fn(async()=>envelope());
 const bridge=new ManagedActionChatBridge({enabled:()=>true,interpret} as unknown as ManagedActionCandidateInterpreter,(c,t,context)=>resolver.resolve(c,t,context),reads);
 return {customers,products,seasons,reads,find,interpret,bridge};
}
describe('server existing-reference recovery, no malformed salvage',()=>{
 it('reuses unique existing names before review and retains exact sale facts',async()=>{
  const h=harness(),out=await h.bridge.interpret(text,1,11,8);
  expect(out.status).toBe('recognized');expect(out.actions).toHaveLength(1);
  expect(out.actions?.[0]).toMatchObject({kind:'sale.create',input:{customerId:2,seasonId:1,mode:'on_spot',lines:[{boxId:5}]}});
  expect(h.interpret).toHaveBeenCalledTimes(1);expect(h.interpret).toHaveBeenCalledWith({ownerId:11,conversationId:8,text});
  for(const call of h.find.mock.calls)expect((call as any)[1]?.where?.userId).toBe(11);
 });
 it('leaves already correct response untouched',async()=>{const h=harness();h.interpret.mockResolvedValue(envelope([sale]));expect((await h.bridge.interpret(text,1,11,8)).status).toBe('recognized');expect(h.reads.listCustomers).not.toHaveBeenCalled();});
 it.each(['missingCustomer','missingProduct','duplicateCustomer','duplicateProduct','archivedCustomer','archivedProduct','wrongSeason'] as const)('refuses %s',async issue=>{
  const h=harness();if(issue==='missingCustomer')h.customers.splice(0);if(issue==='missingProduct')h.products.splice(0);
  if(issue==='duplicateCustomer')h.customers.push({...h.customers[0],id:20});if(issue==='duplicateProduct')h.products.push({...h.products[0],id:40});
  if(issue==='archivedCustomer')h.customers[0].archivedAt=1;if(issue==='archivedProduct')h.products[0].archivedAt=1;if(issue==='wrongSeason')h.products[0].categoryId=99;
  expect((await h.bridge.interpret(text,1,11,8)).actions).toBeUndefined();
 });
 it('never drops explicit create intent or additional requested clauses',async()=>{
  for(const extra of ['צור לקוח בשם לקוח דמה ; ','צור מוצר בשם לולב ; ','שלח הודעה ; ']){const h=harness();expect((await h.bridge.interpret(extra+text,1,11,8)).actions).toBeUndefined();}
 });
 it('never drops extra fields or malformed fields from the redundant proposal',async()=>{
  for(const bad of [{...customer,fields:[...customer.fields,f('phone','123')]},{...product,fields:[...product.fields,f('basePrice',null,'')]},{...customer,fields:[f('name','לקוח דמה','')]}]){
   const h=harness();h.interpret.mockResolvedValue(envelope([bad,sale]));expect((await h.bridge.interpret(text,1,11,8)).actions).toBeUndefined();
   expect(await existingReferenceRecovery(envelope([bad,sale]),text,ctx,h.reads)).toBeNull();
  }
 });
 it('does not repair malformed retained sale facts or silently drop requested price',async()=>{
  const h=harness();h.interpret.mockResolvedValue(envelope([customer,product,{...sale,fields:sale.fields.map(v=>v.path==='lines.0.cartons'?f(v.path,1,''):v)}]));
  expect((await h.bridge.interpret(text,1,11,8)).actions).toBeUndefined();
  expect((await harness().bridge.interpret(text+' במחיר 9 ליחידה',1,11,8)).actions).toBeUndefined();
 });
 it('rechecks local binding identity before producing canonical actions',async()=>{
  const h=harness();(h.reads.listProducts as jest.Mock).mockImplementation(async()=>[{...h.products[0],id:400}]);
  expect((await h.bridge.interpret(text,1,11,8)).actions).toBeUndefined();
 });
 it('recovers explicit order and retains price override without inventing dependencies',async()=>{
  const h=harness(),order:ActionCandidate={kind:'order.create',fields:sale.fields.filter(v=>v.path!=='mode').concat(f('status','active','פעילה'),f('lines.0.overridePrice',9,'9 ליחידה'))};
  h.interpret.mockResolvedValue(envelope([customer,product,order]));
  const out=await h.bridge.interpret('צור הזמנה פעילה ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב" 1 קרטון במחיר 9 ליחידה',1,11,8);
  expect(out.actions).toMatchObject([{kind:'order.create',input:{customerId:2,mode:'pre_order',status:'active',lines:[{boxId:5,overridePrice:9}]}}]);
 });
 it('refuses identical repeated ambiguous clauses and unused or duplicate creates',async()=>{
  const h=harness();h.interpret.mockResolvedValue(envelope([customer,product,sale,sale]));expect((await h.bridge.interpret(text+' ; '+text,1,11,8)).actions).toBeUndefined();
  expect(await existingReferenceRecovery(envelope([customer,customer,sale]),text,ctx,h.reads)).toBeNull();
  expect(await existingReferenceRecovery(envelope([{kind:'product.create',fields:[f('name','לא מוזכר')]},sale]),text,ctx,h.reads)).toBeNull();
 });
 it('keeps a legitimate ordered multi-operation request intact after redundant removal',async()=>{
  const h=harness();h.interpret.mockResolvedValue(envelope([customer,product,sale,{...sale,fields:sale.fields.map(v=>v.path==='mode'?f('mode','on_credit','בהקפה'):v)}]));
  const out=await h.bridge.interpret(text+' ; '+text.replace('במקום','בהקפה'),1,11,8);
  expect(out.actions?.map(a=>a.input?.['mode'])).toEqual(['on_spot','on_credit']);
  // This is candidate resolution only. Core still rejects conflicting box claims
  // atomically rather than committing two uses of the same fixture carton.
 });
});
