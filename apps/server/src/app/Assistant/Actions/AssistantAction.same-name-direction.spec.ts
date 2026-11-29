import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';
import { CustomerEntity, SupplierEntity } from '../../entities/entities';
const f=(path:string,value:string|number|boolean|null,evidence=String(value))=>({path,value,evidence});
const NAME='דנה כהן';
const dsBoth=()=>{const base:any=fakeDs();const orig=base.manager.find;const find=async(e:unknown,o?:unknown)=>e===CustomerEntity?[{id:101,name:NAME,userId:11,archivedAt:null}]:e===SupplierEntity?[{id:102,name:NAME,userId:11,archivedAt:null}]:orig(e,o);const m={...base.manager,find};return {...m,manager:m} as never;};
let warn:jest.SpyInstance;beforeEach(()=>{warn=jest.spyOn(Logger,'warn').mockImplementation(()=>undefined);});afterEach(()=>warn.mockRestore());
const run=async(text:string,kind:'payment.customer'|'payment.supplier')=>{warn.mockClear();const role=kind==='payment.customer'?'customer':'supplier';const c=[{kind,fields:[f(role,NAME),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const managed={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(dsBoth(),managed).interpret(text,13,11,233);return {s:r.status,k:(r.actions??[]).map((a:any)=>a.kind),c:warn.mock.calls.map((x:any)=>x[0]).filter((x:any)=>x&&typeof x==='object'&&String(x.event).includes('rejection')).map((x:any)=>[x.code,x.sub].filter(Boolean).join(':'))};};
const D=' 50 שקל במזומן בתאריך 2026-11-26';
type K='payment.customer'|'payment.supplier';
const cases:[string,string,K,string][]=[
 ['explicit customer role, right kind',"הלקוח "+NAME+' שילם'+D,'payment.customer','recognized'],
 ['explicit customer role, wrong kind',"הלקוח "+NAME+' שילם'+D,'payment.supplier','clause_binding:residual_token'],
 ['explicit supplier role quoted, right kind','שילמתי לספק "'+NAME+'"'+D,'payment.supplier','recognized'],
 ['explicit supplier role, wrong kind','שילמתי לספק "'+NAME+'"'+D,'payment.customer','clause_binding:residual_token'],
 ['roleless paid-by, customer kind','"'+NAME+'" שילם'+D,'payment.customer','payment_party:same_name_other_role'],
 ['roleless paid-by, supplier kind','"'+NAME+'" שילם'+D,'payment.supplier','payment_party:same_name_other_role'],
 ['roleless we-paid-to, customer kind','שילמתי ל'+NAME+D,'payment.customer','payment_party:direction_opposite'],
 ['roleless we-paid-to, supplier kind','שילמתי ל'+NAME+D,'payment.supplier','payment_party:glued_letter'],
];
it.each(cases)('same name in both tables: %s',async(_l,t,k,exp)=>{const r=await run(t,k);if(exp==='recognized'){expect(r.s).toBe('recognized');expect(r.k).toEqual([k]);}else{expect(r.s).toBe('clarification');expect(r.k).toEqual([]);expect(r.c[0]).toBe(exp);}});
describe('unquoted supplier payment name bound (candidate)',()=>{
 const ok=async(t:string,name:string,kind:K='payment.supplier')=>{const role=kind==='payment.customer'?'customer':'supplier';const c=[{kind,fields:[f(role,name),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const managed={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(fakeDs(),managed).interpret(t,13,11,233);return r.status;};
 it('unquoted supplier name before amount/method/date passes when exact',async()=>{expect(await ok('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm')).toBe('recognized');});
 it('still refuses a shortened or extended name',async()=>{expect(await ok('שילמתי לספק UIQA ספק Fresh Farm'+D,'Fresh Farm')).toBe('clarification');expect(await ok('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm 50')).toBe('clarification');});
 it('name with digits is not truncated at a bare number',async()=>{expect(await ok('שילמתי לספק UIQA ספק Fresh Farm 2'+D,'UIQA ספק Fresh Farm')).toBe('clarification');});
});
