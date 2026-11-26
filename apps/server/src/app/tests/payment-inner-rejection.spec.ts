import {BusinessActionCandidateResolver} from '../Assistant/Actions/AssistantAction.business-resolver';
import {SeasonEntity,CustomerEntity} from '../entities/entities';
const cell=require('./finite-oracle-cells.fixture.json').find((x:any)=>x.id==='customer-check');
// adoption: the unquoted glued 'מלקוח דמה' now clarifies before resolution (approved contract change); mutations run on the quoted-party text so each enum is still isolated.
const QT=cell.text.replace('מלקוח דמה','מ"לקוח דמה"');
const ctx={ownerId:17,conversationId:1,currentSeasonId:1,previousActions:[]};
const copy=()=>JSON.parse(JSON.stringify(cell.candidate));
const set=(c:any,p:string,v:any,e?:string)=>{const f=c.fields.find((x:any)=>x.path===p);f.value=v;if(e!==undefined)f.evidence=e;};
const manager=(empty=false)=>({find:async(E:any)=>E===SeasonEntity?(empty?[]:[{id:1,userId:17,name:'ארבעת המינים 2026'}]):E===CustomerEntity?[{id:1,userId:17,name:'לקוח דמה'}]:[]});
describe('bounded business rejection observer LOCAL only',()=>{
 const cases:any[]=[
 ['preconditions',(c:any)=>{},'',false],
 ['typed_field',(c:any)=>set(c,'amount','50'),QT,false],
 ['season_not_unique',(c:any)=>{},QT,true],
 ['intent',(c:any)=>{},'לקוח דמה 50 שקלים בצק 2026-11-21 2026-11-22',false],
 ['payment_currency',(c:any)=>{set(c,'amount',50,'50');},QT.replace('50 שקלים','50'),false],
 ['payment_party',(c:any)=>set(c,'customer','דמה'),QT,false],
 ['payment_method',(c:any)=>set(c,'method','צק'),QT,false],
 ['payment_paid_date',(c:any)=>set(c,'paidAt','2026-02-30','2026-02-30'),QT.replace('2026-11-21','2026-02-30'),false],
 ['payment_due_date',(c:any)=>set(c,'dueDate','2026-02-30','2026-02-30'),QT.replace('2026-11-22','2026-02-30'),false],
 ['payment_schema',(c:any)=>set(c,'amount',-50,'-50 שקלים'),QT.replace('50 שקלים','-50 שקלים'),false],
 ];
 it.each(cases)('%s preserves absent/collecting/throwing results and emits only one enum',async(code,change,text,empty)=>{const c=copy();change(c);const seen:string[]=[];const baseline=await new BusinessActionCandidateResolver(manager(empty) as any).resolve(c,text,ctx);expect(baseline).toBeNull();expect(await new BusinessActionCandidateResolver(manager(empty) as any,k=>seen.push(k)).resolve(c,text,ctx)).toEqual(baseline);expect(seen).toEqual([code]);expect(await new BusinessActionCandidateResolver(manager(empty) as any,()=>{throw Error('observer');}).resolve(c,text,ctx)).toEqual(baseline);});
 it.each([false,true])('positive original and number-only have no diagnostic, throwing hook cannot change success %s',async(numberOnly)=>{const c=copy();if(numberOnly)c.fields.find((f:any)=>f.path==='amount').evidence='50';const seen:string[]=[];const baseline=await new BusinessActionCandidateResolver(manager() as any).resolve(c,QT,ctx);expect(baseline?.[0].kind).toBe('payment.customer');expect(await new BusinessActionCandidateResolver(manager() as any,k=>seen.push(k)).resolve(c,QT,ctx)).toEqual(baseline);expect(seen).toEqual([]);expect(await new BusinessActionCandidateResolver(manager() as any,()=>{throw null;}).resolve(c,QT,ctx)).toEqual(baseline);});
});