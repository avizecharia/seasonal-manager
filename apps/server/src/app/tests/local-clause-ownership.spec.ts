import {resolveActionCandidates} from '../Assistant/Actions/AssistantAction.candidate';
const f=(path:string,value:string|number,evidence=String(value))=>({path,value,evidence});
const name='לקוח ניסוי חדש',customer={kind:'customer.create',fields:[f('name',name)]},sale={kind:'sale.create',fields:[f('customer',name),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
const create='צור לקוח בשם "'+name+'"',sell='צור מכירה במקום ללקוח בשם "'+name+'" עבור מוצר בשם "לולב", 1 קרטון';
const run=async(text:string,candidates:unknown[])=>{const seen:{kind:string;text:string}[]=[];const out=await resolveActionCandidates({outcome:'propose',candidates},text,async(c,t)=>{seen.push({kind:c.kind,text:t});return [{kind:c.kind,input:{}}];});return {out,seen};};
describe('narrow clause ownership uses candidate full consumption before unique assignment',()=>{
 it('minimal repeated name create owns create-customer clause, sale owns sale clause',async()=>{const r=await run(create+' ; '+sell,[customer,sale]);expect(r.out.actions?.map(a=>a.kind)).toEqual(['customer.create','sale.create']);expect(r.seen).toEqual([{kind:'customer.create',text:create},{kind:'sale.create',text:sell}]);});
 it('preserves output order, not a sort or implicit ref instruction',async()=>{const r=await run(sell+' ; '+create,[sale,customer]);expect(r.out.actions?.map(a=>a.kind)).toEqual(['sale.create','customer.create']);});
 it.each([
  ['same repeated create clauses remain ambiguous',create+' ; '+create,[customer,customer]],
  ['create extra on sale-only request is refused',sell,[customer,sale]],
  ['missing explicit create candidate never becomes a partial sale',create+' ; '+sell,[sale]],
  ['duplicate create cannot reuse clause',create+' ; '+sell,[customer,customer,sale]],
  ['unconsumed third action refuses whole message',create+' ; '+sell+' ; שלח הודעה לספק',[customer,sale]],
  ['negated create refuses entire group','אל '+create+' ; '+sell,[customer,sale]],
  ['quoted create words do not authorize a create','צור מכירה במקום ללקוח בשם "צור לקוח בשם אחר" עבור מוצר בשם "לולב", 1 קרטון',[customer,sale]],
  ['invented evidence is refused',create+' ; '+sell,[{...customer,fields:[f('name',name,'not present')]},sale]],
 ])('%s',async(_label,text,candidates)=>{const r=await run(text as string,candidates as unknown[]);expect(r.out.actions).toBeUndefined();});
});
