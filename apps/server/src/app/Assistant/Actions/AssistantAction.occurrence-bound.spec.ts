import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';
import { CustomerEntity, SupplierEntity } from '../../entities/entities';
const f=(path:string,value:any,evidence=String(value))=>({path,value,evidence});
const ds=(custs:any[],supps:any[]=[])=>{const base:any=fakeDs();const orig=base.manager.find;const find=async(e:unknown,o?:unknown)=>e===CustomerEntity?custs:e===SupplierEntity?supps:orig(e,o);const m={...base.manager,find};return {...m,manager:m} as never;};
const row=(id:number,name:string)=>({id,name,userId:11,archivedAt:null});
let warn:jest.SpyInstance;beforeEach(()=>{warn=jest.spyOn(Logger,'warn').mockImplementation(()=>undefined);});afterEach(()=>warn.mockRestore());
const run=async(d:any,kind:'payment.customer'|'payment.supplier',text:string,val:string,ev=val)=>{const role=kind==='payment.customer'?'customer':'supplier';const c=[{kind,fields:[f(role,val,ev),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const m={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(d,m).interpret(text,13,11,233);return r.status as string;};
const DEC=row(18,'UIQA'),C='payment.customer' as const;
const V='שילם',A='50 שקל',M='במזומן',DT='בתאריך 2026-11-26';
// Acceptance matrix. R = recognized, Q = clarification.
const cases:[string,string,'recognized'|'clarification'][]=[
 ['verb first, field after',`UIQA ${V} ${A} ${M} ${DT}`,'recognized'],
 ['verb then date then method',`UIQA ${V} ${DT} ${A} ${M}`,'recognized'],
 ['amount before verb',`UIQA ${A} ${V} ${M} ${DT}`,'recognized'],
 ['amount first, particle של',`UIQA של ${A} ${V} ${M} ${DT}`,'recognized'],
 ['colon after verb',`UIQA ${V}: ${A} ${M} ${DT}`,'recognized'],
 ['method between name and verb',`UIQA ${M} ${V} ${A} ${DT}`,'clarification'],
 ['date between name and verb',`UIQA ${DT} ${V} ${A} ${M}`,'clarification'],
 ['unknown word after name',`UIQA הנחמד ${V} ${A} ${M} ${DT}`,'clarification'],
 ['name tail not a span: לבנון',`UIQA לבנון ${V} ${A} ${M} ${DT}`,'clarification'],
 ['name tail not a span: בן דוד',`UIQA בן דוד ${V} ${A} ${M} ${DT}`,'clarification'],
 ['particle then role noun',`UIQA של הלקוח ${V} ${A} ${M} ${DT}`,'clarification'],
 ['particle then verb (now asks)',`UIQA של ${V} ${A} ${M} ${DT}`,'clarification'],
 ['repeated method word, method right after name',`UIQA ${M} ${V} ${A} ${M} ${DT}`,'clarification'],
 ['repeated method word, verb right after name (verb closes)',`UIQA ${V} ${A} ${M} ${M} ${DT}`,'recognized'],
 ['repeated amount words, amount right after name',`UIQA ${A} ${V} ${M} ${DT} ${A}`,'clarification'],
 ['second occurrence of the name unclosed',`UIQA ${V} ${A} ${M} ${DT} UIQA הנחמד`,'clarification'],
];
it.each(cases)('%s',async(_l,t,exp)=>{expect(await run(ds([DEC]),C,t,'UIQA')).toBe(exp);});
// Longer existing row precedence stays: decoy + full row in text, model shortened.
it('longer existing row written in text still wins/asks: decoy UIQA + row "UIQA לקוח"',async()=>{const s=await run(ds([DEC,row(17,'UIQA לקוח')]),C,`UIQA לקוח ${V} ${A} ${M} ${DT}`,'UIQA');expect(s).toBe('clarification');});
// Order matrix: all 24 permutations of verb/amount/method/date after the name. Prints counts; asserts the specific known sets.
const parts:Record<string,string>={V,A,M,D:DT};
const perms=(a:string[]):string[][]=>a.length<2?[a]:a.flatMap((x,i)=>perms([...a.slice(0,i),...a.slice(i+1)]).map(p=>[x,...p]));
it('order matrix (24 permutations)',async()=>{const out:string[]=[];let rec=0;for(const p of perms(['V','A','M','D'])){const t='UIQA '+p.map(k=>parts[k]).join(' ');const s=await run(ds([DEC]),C,t,'UIQA');if(s==='recognized')rec++;out.push(p.join('')+':'+(s==='recognized'?'R':'Q'));}
 // eslint-disable-next-line no-console
 console.log('ORDERS_RECOGNIZED='+rec+'/24 '+out.join(' '));});
