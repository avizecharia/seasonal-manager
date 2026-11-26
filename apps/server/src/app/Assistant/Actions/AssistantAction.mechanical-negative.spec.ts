import {mechanicalActionWireExample as encode,parseMechanicalActionModelCandidates as decode,mechanicalActionWireDiagnostic as diagnostic,MECHANICAL_PATHS} from './AssistantAction.mechanical-wire';
import {resolveActionCandidates} from './AssistantAction.candidate';
const fixture=require('../../tests/lossless-typed-wire.fixture.json'),clone=(x:any)=>JSON.parse(JSON.stringify(x));
const sale=()=>encode(fixture.cells[0].envelope) as any;
const update=()=>encode({outcome:'propose',candidates:[{kind:'product.update',target:{label:'Target',evidence:'Target'},fields:[{path:'basePrice',value:0,evidence:'0'}]}]}) as any;
describe('mechanical facts exact rejection and positive controls',()=>{
 it.each([false,true,0,12.5,null])('preserves typed scalar %p exactly',value=>{
  const c:any={outcome:'propose',candidates:[{kind:'product.update',target:{label:'Target',evidence:'Target'},fields:[{path:typeof value==='boolean'?'carryOver':value===null?'grade':'basePrice',value,evidence:'literal'}]}]};expect(decode(encode(c))).toEqual(c);
 });
 it('target position may change, ordinary field order cannot',()=>{const raw=update();raw.a[0].f.push(raw.a[0].f.shift());expect(decode(raw)).toEqual({outcome:'propose',candidates:[{kind:'product.update',target:{label:'Target',evidence:'Target'},fields:[{path:'basePrice',value:0,evidence:'0'}]}]});});
 it.each(['missing_target','duplicate_target','forbidden_target','wrong_target_scalar','unknown_path','legacy_target','legacy_all','missing_value','wrong_value_object','duplicate_field','mixed','empty','wrong_kind','extra_key','too_many_ordinary','bad_index','leadingzero_index'])('whole rejects %s',name=>{
  let r=update();const f=r.a[0].f;
  switch(name){case'missing_target':f.shift();break;case'duplicate_target':f.push(clone(f[0]));break;case'forbidden_target':r.a[0].k='product.create';break;case'wrong_target_scalar':f[0].v=0;break;case'unknown_path':f[1].p='SECRET_UNKNOWN';break;case'legacy_target':f[1].p='target';break;case'legacy_all':f[1].p='all';break;case'missing_value':delete f[1].v;break;case'wrong_value_object':f[1].v={};break;case'duplicate_field':f.push(clone(f[1]));break;case'mixed':r.c='unsupported_clause';break;case'empty':r.a=[];break;case'wrong_kind':r.a[0].k='SECRET_KIND';break;case'extra_key':r.SECRET_KEY='SECRET_VALUE';break;case'too_many_ordinary':r.a[0].f=[f[0],...MECHANICAL_PATHS.filter(p=>p!=='$target').slice(0,61).map(p=>({p,v:0,e:'0'}))];break;case'bad_index':f[1].p='lines.20.product';break;case'leadingzero_index':f[1].p='lines.01.product';break;}
  expect(decode(r)).toBeNull();expect(JSON.stringify(diagnostic(r))).not.toMatch(/SECRET_/);
 });
 it.each(['description','translation','paraphrase','whole_message','inside_eleven','negative_quantity','wrong_clause','omitted_trailing_unsupported'])('source-semantic rejects %s',async name=>{
  const raw=sale();let text=fixture.cells[0].message;
  if(name==='description')raw.a[0].f[0].e='customer name';if(name==='translation')raw.a[0].f[0].e='dummy customer';if(name==='paraphrase')raw.a[0].f[0].e='לקוח דמיוני';if(name==='whole_message')raw.a[0].f.forEach((f:any)=>f.e=text);if(name==='inside_eleven')text=text.replace('1 קרטון','11 קרטון');if(name==='negative_quantity')text=text.replace('1 קרטון','-1 קרטון');if(name==='wrong_clause'){text+='; הוסף לקוח בשם "לקוח חדש"';raw.a[0].f[0].e='לקוח חדש';}if(name==='omitted_trailing_unsupported')text+='; שלח הודעה לכל הלקוחות';
  const resolver=jest.fn().mockResolvedValue([{kind:'sale.create',input:{}}]);const out=await resolveActionCandidates(decode(raw),text,resolver);expect(out.actions).toBeUndefined();
 });
 it('valid exact source reaches a real positive resolver control',async()=>{const resolver=jest.fn().mockResolvedValue([{kind:'sale.create',input:{}}]);expect((await resolveActionCandidates(decode(sale()),fixture.cells[0].message,resolver)).actions).toHaveLength(1);expect(resolver).toHaveBeenCalledTimes(1);});
 it('a source-valid reference on create rejects whole before any resolver',async()=>{const raw=encode(fixture.cells[1].envelope) as any;raw.a[1].f=raw.a[1].f.filter((f:any)=>f.p!=='status');raw.a[1].f.push({p:'$target',v:'draft',e:'טיוטה'});const resolver=jest.fn();const parsed=decode(raw);expect(parsed).toBeNull();expect((await resolveActionCandidates(parsed,fixture.cells[1].message,resolver)).actions).toBeUndefined();expect(resolver).not.toHaveBeenCalled();});
});
