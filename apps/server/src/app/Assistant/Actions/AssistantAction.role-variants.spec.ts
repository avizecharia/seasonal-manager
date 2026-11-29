import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';
import { CustomerEntity, SupplierEntity } from '../../entities/entities';
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const ds=(custs:any[],supps:any[]=[])=>{const base:any=fakeDs();const orig=base.manager.find;const find=async(e:unknown,o?:unknown)=>e===CustomerEntity?custs:e===SupplierEntity?supps:orig(e,o);const m={...base.manager,find};return {...m,manager:m} as never;};
const row=(id:number,name:string)=>({id,name,userId:11,archivedAt:null});
let warn:jest.SpyInstance;beforeEach(()=>{warn=jest.spyOn(Logger,'warn').mockImplementation(()=>undefined);});afterEach(()=>warn.mockRestore());
const run=async(d:any,kind:'payment.customer'|'payment.supplier',text:string,val:string)=>{warn.mockClear();const role=kind==='payment.customer'?'customer':'supplier';const c=[{kind,fields:[f(role,val),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const m={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(d,m).interpret(text,13,11,233);return {s:r.status,id:(r.actions??[]).map((a:any)=>a.input?.customerId??a.input?.supplierId),c:warn.mock.calls.map((x:any)=>x[0]).filter((x:any)=>x&&typeof x==='object'&&String(x.event).includes('rejection')).map((x:any)=>[x.code,x.sub].filter(Boolean).join(':'))};};
const D=' 50 שקל במזומן בתאריך 2026-11-26';
const A=row(17,'UIQA לקוח'),DEC=row(18,'UIQA');
const C='payment.customer' as const,S='payment.supplier' as const;
it.each([
 ['V1 definite after: UIQA הלקוח שילם, decoy only',ds([DEC]),C,'UIQA הלקוח שילם'+D,'UIQA','?'],
 ['V2 plural: UIQA לקוחות שילמו, decoy only',ds([DEC]),C,'UIQA לקוחות שילם'+D,'UIQA','?'],
 ['V3 glued ל: UIQA ללקוח שילם, decoy only',ds([DEC]),C,'UIQA ללקוח שילם'+D,'UIQA','?'],
 ['V4 glued ה+ל: שילם UIQA לקוח (role at end), decoy only',ds([DEC]),C,'שילם UIQA לקוח'+D,'UIQA','?'],
 ['V5 evidence=full phrase, value UIQA: decoy only',ds([DEC]),C,'UIQA לקוח שילם'+D,'UIQA','?EV:UIQA לקוח'],
 ['V6 evidence=UIQA, text has role after, decoy only',ds([DEC]),C,'UIQA לקוח שילם'+D,'UIQA','?EV:UIQA'],
 ['V7 evidence differs in case: uiqa לקוח, decoy only',ds([DEC]),C,'uiqa לקוח שילם'+D,'UIQA','?'],
 ['V8 two spaces between: UIQA  לקוח',ds([DEC]),C,'UIQA  לקוח שילם'+D,'UIQA','?'],
 ['V9 punctuation between: UIQA, לקוח שילם',ds([DEC]),C,'UIQA, לקוח שילם'+D,'UIQA','?'],
 ['V10 other kind role word: UIQA ספק שילם (customer kind)',ds([DEC]),C,'UIQA ספק שילם'+D,'UIQA','?'],
 ['V11 supplier definite: שילמתי ל Fresh הספק',ds([],[row(32,'Fresh')]),S,'שילמתי ל Fresh הספק'+D,'Fresh','?'],
 ['V12 supplier glued: Fresh לספק',ds([],[row(32,'Fresh')]),S,'שילמתי Fresh לספק'+D,'Fresh','?'],
])('%s',async(_l,d,k,t,v,exp)=>{const ev=String(exp).startsWith('?EV:')?String(exp).slice(4):undefined;warn.mockClear();const role=k==='payment.customer'?'customer':'supplier';const c=[{kind:k,fields:[f(role,v,ev??v),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const m={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(d,m).interpret(t,13,11,233);expect(r.status).toBe('clarification');});
