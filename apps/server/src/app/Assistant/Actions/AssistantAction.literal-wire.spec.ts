import {ACTION_INPUT_REQUIREMENTS} from './AssistantAction.requirements';
import {COMPACT_CLARIFY_TOKENS,parseStrictActionModelCandidates,strictActionWireExample} from './AssistantAction.strict-wire';
import {INTACT_SCHEMA,INTACT_SYSTEM,INTACT_FORMAT,intactActionModelRequest,intactActionWireExample,intactActionWireDiagnostic,parseIntactActionModelCandidates} from './AssistantAction.literal-wire';
import {promptTokenBound} from '../Helpers/GroqAssistant.engine';
const Ajv=require('ajv/dist/2020');
const grammar=new Ajv({strict:false}).compile(INTACT_SCHEMA);
const fixtures=require('../../tests/lossless-typed-wire.fixture.json');
const clone=(x:any)=>JSON.parse(JSON.stringify(x));
describe('intact full-kind typed scalar contract, actual application path',()=>{
 it('preserves the exact accepted prompt and schema sizes and 800 UTF16 interface',()=>{
  expect(Buffer.byteLength(INTACT_SYSTEM)).toBe(1768);expect(Buffer.byteLength(JSON.stringify(INTACT_SCHEMA))).toBe(1462);
  expect(promptTokenBound([...intactActionModelRequest('א'.repeat(800)).messages,{content:JSON.stringify(INTACT_FORMAT)}])).toBe(4957);
  expect(()=>intactActionModelRequest('א'.repeat(801))).toThrow('invalid_message');
 });
 it.each(Object.keys(ACTION_INPUT_REQUIREMENTS))('losslessly roundtrips full kind %s',(kind:string)=>{
  const source=fixtures.cells.flatMap((c:any)=>c.envelope.candidates??[]).find((c:any)=>c.kind===kind);
  expect(source).toBeDefined();const e:any={outcome:'propose',candidates:[source]};
  const wire=intactActionWireExample(e);expect(grammar(wire)).toBe(true);
  expect(parseIntactActionModelCandidates(wire)).toEqual(e);

 });
 it.each(fixtures.cells)('unchanged cell $id schema and canonical inverse', (c:any)=>{
  const w=intactActionWireExample(c.envelope);expect(grammar(w)).toBe(true);expect(parseIntactActionModelCandidates(w)).toEqual(c.envelope);
 });
 it.each(COMPACT_CLARIFY_TOKENS)('preserves clarification %s',(c:string)=>{expect(parseIntactActionModelCandidates({a:[],c})).toEqual(parseStrictActionModelCandidates({a:[],c}));});
 it.each(['abc',0,12.5,false,true,null,-10000000,4102444800000])('preserves scalar without coercion %p',v=>{
  const e:any={outcome:'propose',candidates:[{kind:'product.update',target:{label:'מוצר בדיקה',evidence:'מוצר בדיקה'},fields:[{path:'basePrice',value:v,evidence:'literal'}]}]};
  const w=intactActionWireExample(e);expect(grammar(w)).toBe(true);expect(parseIntactActionModelCandidates(w)).toEqual(parseStrictActionModelCandidates(strictActionWireExample(e)));
 });
 const base=()=>intactActionWireExample(fixtures.cells[0].envelope) as any;
 const cases:any[]=[['unknown root',(w:any)=>w.secret='PRIVATE_ATTACK'],['invalid kind',(w:any)=>w.a[0].k='customer.delete'],['kind tuple',(w:any)=>w.a[0].k=['customer','create']],['unexpected target',(w:any)=>w.a[0].t={l:'target',e:'target'}],['empty evidence',(w:any)=>w.a[0].f[0].e=''],['missing scalar',(w:any)=>delete w.a[0].f[0].v],['object scalar',(w:any)=>w.a[0].f[0].v={secret:'PRIVATE_ATTACK'}],['extra old slot',(w:any)=>w.a[0].f[0].n=1],['duplicate path',(w:any)=>w.a[0].f.push(clone(w.a[0].f[0]))],['wrong target array',(w:any)=>w.a[0].t=[]],['mixed clarify',(w:any)=>w.c='unsupported_clause'],['path outside catalog',(w:any)=>w.a[0].f[0].p='password']];
 it.each(cases)('rejects %s and diagnostics never contain data',(name,mutate)=>{const w=base();mutate(w);expect(parseIntactActionModelCandidates(w)).toBeNull();expect(JSON.stringify(intactActionWireDiagnostic(w))).not.toContain('PRIVATE_ATTACK');});
 it('rejects missing target, empty proposal, wrong root and null proof',()=>{
  for(const w of [{a:[{k:'customer.remove',t:null,f:[]}],c:'ok'},{a:[],c:'ok'},null,{a:[{k:'customer.create',t:null,f:[{p:'name',v:'abc',e:null}]}],c:'ok'}])expect(parseIntactActionModelCandidates(w)).toBeNull();
 });
});

// Target evidence continues to be checked against original source, independently of prompt wording.
import {resolveActionCandidates} from './AssistantAction.candidate';
import {INTACT_SYSTEM as V7_SYSTEM,INTACT_SCHEMA as V7_SCHEMA} from './AssistantAction.intact-wire';
describe('literal prompt-only successor semantics',()=>{
 it('preserves schema and body shape except the reviewed system instruction',()=>{
  expect(INTACT_SCHEMA).toEqual(V7_SCHEMA);expect(Buffer.byteLength(INTACT_SYSTEM)-Buffer.byteLength(V7_SYSTEM)).toBe(112);
 });
 it.each(['field description','translated customer','Target'])('rejects target evidence not grounded in original text: %s',async evidence=>{
  const resolver=jest.fn().mockResolvedValue(5);
  const result=await resolveActionCandidates({outcome:'propose',candidates:[{kind:'customer.remove',target:{label:'Target',evidence},fields:[]}]},'remove Different',resolver);
  expect(result.actions).toBeUndefined();expect(resolver).not.toHaveBeenCalled();
 });
 it('rejects source-substring evidence that omits exact target label',async()=>{
  const resolver=jest.fn().mockResolvedValue(5);
  const result=await resolveActionCandidates({outcome:'propose',candidates:[{kind:'customer.remove',target:{label:'Target',evidence:'Different'},fields:[]}]},'remove Different Target',resolver);
  expect(result.actions).toBeUndefined();expect(resolver).not.toHaveBeenCalled();
 });
});
