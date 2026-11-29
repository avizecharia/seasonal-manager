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
const DEC=row(18,'UIQA'),C='payment.customer' as const;
const SU=row(32,'Fresh');const S='payment.supplier' as const;
type T=[string,any[],'payment.customer'|'payment.supplier',string,string,string];
const cases:T[]=[
 ['G1 UIQA 50 שקל שילם במזומן בתאריך',[DEC],C,'UIQA 50 שקל שילם במזומן בתאריך 2026-11-26','UIQA','recognized'],
 ['G2 UIQA במזומן שילם 50 שקל בתאריך',[DEC],C,'UIQA במזומן שילם 50 שקל בתאריך 2026-11-26','UIQA','recognized'],
 ['G3 UIQA בתאריך שילם',[DEC],C,'UIQA בתאריך 2026-11-26 שילם 50 שקל במזומן','UIQA','recognized'],
 ['G4 UIQA שילם: 50',[DEC],C,'UIQA שילם: 50 שקל במזומן בתאריך 2026-11-26','UIQA','recognized'],
 ['G5 UIQA ושילם',[DEC],C,'UIQA ושילם'+D,'UIQA','recognized'],
 ['G6 UIQA של 50 שקל שילם',[DEC],C,'UIQA של 50 שקל שילם במזומן בתאריך 2026-11-26','UIQA','recognized'],
 ['G7 UIQA שילם לי',[DEC],C,'UIQA שילם לי'+D,'UIQA','recognized'],
 ['G8 UIQA עבור שילם?',[DEC],C,'UIQA שילם עבור הזמנה'+D,'UIQA','recognized'],
 ['D5 name tail = field word במזומן: אבי במזומן',[row(5,'אבי')],C,'אבי במזומן שילם 50 שקל בתאריך 2026-11-26','אבי','clarification'],
 ['D6 name tail = ל + word: UIQA לבנון',[DEC],C,'UIQA לבנון שילם'+D,'UIQA','clarification'],
 ['D7 name tail = בן: UIQA בן',[DEC],C,'UIQA בן דוד שילם'+D,'UIQA','clarification'],
];
it.each(cases)('%s',async(_l,rows,k,t,v,exp)=>{const d=k===C?ds(rows):ds([],rows.length?rows:[SU]);const r=await run(d as any,k,t,v);const pinned=/^(G1|G4|G6) /.test(_l)?'recognized':'clarification';expect(r.s).toBe(pinned);});
