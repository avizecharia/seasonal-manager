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
 ['C1 decoy only, text "UIQA לקוח שילם", value UIQA (was id 18)',ds([DEC]),C,'UIQA לקוח שילם'+D,'UIQA','clarification'],
 ['C2 decoy+full, text full, value UIQA (core covers)',ds([A,DEC]),C,'UIQA לקוח שילם'+D,'UIQA','clarification'],
 ['C3 decoy+full, text full, value full',ds([A,DEC]),C,'UIQA לקוח שילם'+D,'UIQA לקוח','recognized'],
 ['C4 only full row, text full, value UIQA (source-bound, intended)',ds([A]),C,'UIQA לקוח שילם'+D,'UIQA','recognized'],
 ['C5 preceding role, short row: הלקוח UIQA שילם',ds([A,DEC]),C,'הלקוח UIQA שילם'+D,'UIQA','recognized'],
 ['C6 short row, no role: UIQA שילם',ds([A,DEC]),C,'UIQA שילם'+D,'UIQA','recognized'],
 ['C7 preceding role + trailing role: הלקוח UIQA לקוח שילם, decoy only',ds([DEC]),C,'הלקוח UIQA לקוח שילם'+D,'UIQA','clarification'],
 ['C8 ordinary name decoy only: דנה לקוח שילם, row דנה',ds([row(1,'דנה')]),C,'דנה לקוח שילם'+D,'דנה','clarification'],
 ['C9 ordinary preceding: הלקוח דנה שילם, row דנה',ds([row(1,'דנה')]),C,'הלקוח דנה שילם'+D,'דנה','recognized'],
 ['S1 supplier trailing role "Fresh ספק" decoy only',ds([],[row(32,'Fresh')]),S,'שילמתי לספק Fresh ספק'+D,'Fresh','clarification'],
 ['S2 supplier role before: שילמתי לספק Fresh, row Fresh',ds([],[row(32,'Fresh')]),S,'שילמתי לספק Fresh'+D,'Fresh','recognized'],
 ['S3 supplier full name row "Fresh ספק", value full',ds([],[row(31,'Fresh ספק')]),S,'שילמתי לספק "Fresh ספק"'+D,'Fresh ספק','recognized'],
 ['S4 supplier no role word, trailing: Fresh ספק שילמתי? (roleless)',ds([],[row(32,'Fresh')]),S,'שילמתי ל Fresh ספק'+D,'Fresh','clarification'],
])('%s',async(_l,d,k,t,v,exp)=>{const r=await run(d,k as any,t,v);console.log('ROW',_l,JSON.stringify(r));expect(r.s).toBe(exp);});
