import {parseStrictActionModelCandidates,strictActionWireDiagnostic,strictActionWireExample} from '../Assistant/Actions/AssistantAction.strict-wire';
const fixture=require('./lossless-typed-wire.fixture.json');
const good=()=>JSON.parse(JSON.stringify(strictActionWireExample(fixture.cells[0].envelope)));
const cases:[string,(wire:any)=>unknown,string,string][]=[
 ['undefined',()=>undefined,'any.required','$'],['null',()=>null,'object.base','$'],['array',()=>[],'object.base','$'],['string',()=> 'PRIVATE_VALUE','object.base','$'],
 ['missing actions',w=>{delete w.a;return w;},'any.required','$.a'],['missing sentinel',w=>{delete w.c;return w;},'any.required','$.c'],
 ['empty proposal',w=>({...w,a:[]}),'empty_proposal','$.a'],['unknown sentinel',w=>({...w,c:'PRIVATE_VALUE'}),'any.only','$.c'],
 ['mixed modes',w=>({...w,c:'missing_required'}),'mixed_propose_clarify','$.a'],
 ['extra root key',w=>({...w,PRIVATE_KEY:'PRIVATE_VALUE'}),'object.unknown','$.?'],
 ['extra field key',w=>{w.a[0].f[0].PRIVATE_KEY='PRIVATE_VALUE';return w;},'object.unknown','$.a[0].f[0].?'],
 ['unknown kind part',w=>{w.a[0].k[0]='PRIVATE_VALUE';return w;},'any.only','$.a[0].k[0]'],
 ['reversed kind',w=>{w.a[0].k.reverse();return w;},'unsupported_kind_pair','$.a[0].k'],
 ['missing target array',w=>{delete w.a[0].t;return w;},'any.required','$.a[0].t'],
 ['two target objects',w=>{w.a[0].t=[{l:'Synthetic',e:'Synthetic'},{l:'Synthetic2',e:'Synthetic2'}];return w;},'array.max','$.a[0].t'],
 ['null evidence',w=>{w.a[0].f[0].e=null;return w;},'string.base','$.a[0].f[0].e'],
 ['empty evidence',w=>{w.a[0].f[0].e='';return w;},'string.empty','$.a[0].f[0].e'],
 ['missing evidence',w=>{delete w.a[0].f[0].e;return w;},'any.required','$.a[0].f[0].e'],
 ['missing string slot',w=>{delete w.a[0].f[0].s;return w;},'any.required','$.a[0].f[0].s'],
 ['string slot wrong type',w=>{w.a[0].f[0].s=42;return w;},'string.base','$.a[0].f[0].s'],
 ['number slot wrong type',w=>{w.a[0].f[0].n='42';return w;},'number.base','$.a[0].f[0].n'],
 ['boolean slot wrong type',w=>{w.a[0].f[0].b='false';return w;},'boolean.base','$.a[0].f[0].b'],
 ['empty string',w=>{w.a[0].f[0].s='';return w;},'string.empty','$.a[0].f[0].s'],
 ['two active slots',w=>{w.a[0].f[0].s='Synthetic';w.a[0].f[0].n=1;return w;},'multiple_active_value_slots','$.a[0].f[0]'],
 ['unexpected create target',w=>{w.a[0].t=[{l:'Synthetic',e:'Synthetic'}];return w;},'unexpected_target','$.a[0].t'],
 ['unknown field path',w=>{w.a[0].f[0].p='PRIVATE_VALUE';return w;},'field_not_allowed_for_kind','$.a[0].f[].p'],
 ['reason pair mismatch',()=>({a:[],c:'missing:ambiguous_name'}),'reason_code_category_mismatch','$.c'],
];
describe('actual typed-wire acceptance and decisive body-free diagnostics',()=>{
 it.each(cases)('%s',(label,mutate,code,location)=>{const raw=mutate(good());expect(()=>parseStrictActionModelCandidates(raw)).not.toThrow();expect(parseStrictActionModelCandidates(raw)).toBeNull();const d=strictActionWireDiagnostic(raw);expect(d?.issues).toEqual(expect.arrayContaining([expect.objectContaining({code,location})]));expect(JSON.stringify(d)).not.toMatch(/PRIVATE_KEY|PRIVATE_VALUE/);});
 it.each(fixture.cells.map((c:any)=>[c.id,c.envelope]))('keeps complete semantic fixture%s accepted',(_,envelope)=>{const wire=strictActionWireExample(envelope as any);expect(parseStrictActionModelCandidates(wire)).toEqual(envelope);expect(strictActionWireDiagnostic(wire)).toBeNull();});
 it('keeps evidence required for text, number, boolean and explicit-null fields, outside the frozen matrix',()=>{
  for(const value of ['Warehouse West',7,true,null]){
   const envelope:any={outcome:'propose',candidates:[{kind:'customer.update',target:{label:'Raven Co',evidence:'Raven Co'},fields:[{path:'phone',value,evidence:'clear phone'}]}]};
   const encoded:any=strictActionWireExample(envelope);expect(parseStrictActionModelCandidates(encoded)).toEqual(envelope);expect(encoded.a[0].f[0].e).toBe('clear phone');
   const slots=encoded.a[0].f[0];expect([slots.s,slots.n,slots.b].filter(v=>v!==null)).toHaveLength(value===null?0:1);
   for(const e of [null,'',undefined,3,false]){const bad=JSON.parse(JSON.stringify(encoded));if(e===undefined)delete bad.a[0].f[0].e;else bad.a[0].f[0].e=e;expect(parseStrictActionModelCandidates(bad)).toBeNull();}
  }
 });
 it('bounds diagnostics on an oversized array and never echoes values or supplied keys',()=>{const raw:any={a:Array.from({length:70},()=>({k:['PRIVATE_VALUE'],t:[],f:[{PRIVATE_KEY:'PRIVATE_VALUE'}]})),c:'PRIVATE_VALUE'};const d=strictActionWireDiagnostic(raw);expect(d?.issues.length).toBeLessThanOrEqual(12);expect(JSON.stringify(d)).not.toMatch(/PRIVATE_VALUE|PRIVATE_KEY/);});
});
