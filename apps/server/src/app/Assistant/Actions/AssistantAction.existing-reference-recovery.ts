import {parseActionCandidates, type ActionCandidateEnvelope} from './AssistantAction.candidate';
import type {ActionChatContext} from './AssistantAction.interpreter';
import type {ActionResolverReads, OwnedNameRow} from './AssistantAction.resolver';

const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
/** Local, read-only recovery of name-only model inventions, not malformed output.
 * The returned envelope has NO authority until the unchanged whole-request
 * evidence/coverage/domain resolver accepts it. In particular an explicit create
 * clause left behind by this removal makes that complete resolution fail.
 * No lookup result, identifier, or repair feedback is sent to the provider.
 */
export interface RecoveredReferenceBinding {kind:'customer'|'product';name:string;id:number;categoryId?:number}
export async function existingReferenceRecovery(raw:unknown,text:string,ctx:Readonly<ActionChatContext>,reads:ActionResolverReads):Promise<{envelope:ActionCandidateEnvelope;bindings:RecoveredReferenceBinding[];removedCount:number}|null>{
 const parsed=parseActionCandidates(raw);
 if(!parsed||parsed.outcome!=='propose')return null;
 const removed=parsed.candidates.filter(c=>c.kind==='customer.create'||c.kind==='product.create');
 if(!removed.length)return null;
 // This stage does not reinterpret arbitrary entity operations or dependencies.
 if(removed.some(c=>c.target||c.fields.length!==1||c.fields[0].path!=='name'||typeof c.fields[0].value!=='string'||!c.fields[0].evidence.includes(c.fields[0].value)||!text.includes(c.fields[0].evidence)))return null;
 const retained=parsed.candidates.filter(c=>!removed.includes(c));
 if(!retained.length)return null;
 const seen=new Set<string>();const bindings:RecoveredReferenceBinding[]=[];
 let customers:readonly OwnedNameRow[]|undefined;
 let products:Awaited<ReturnType<ActionResolverReads['listProducts']>>|undefined;
 let seasons:Awaited<ReturnType<ActionResolverReads['listSeasons']>>|undefined;
 for(const c of removed){
  const name=c.fields[0].value as string,key=c.kind+':'+norm(name);
  if(seen.has(key))return null;seen.add(key);
  const consumers=retained.filter(r=>(r.kind==='sale.create'||r.kind==='order.create')&&r.fields.some(f=>
   (c.kind==='customer.create'?f.path==='customer':/^lines\.\d+\.product$/.test(f.path))&&typeof f.value==='string'&&norm(f.value)===norm(name)));
  if(!consumers.length)return null;
  if(c.kind==='customer.create'){
   customers??=await reads.listCustomers(ctx.ownerId);
   const hits=customers.filter(r=>norm(r.name)===norm(name));
   if(hits.length!==1||hits[0].archivedAt!=null)return null;
   bindings.push({kind:'customer',name,id:hits[0].id});
  }else{
   products??=await reads.listProducts(ctx.ownerId);seasons??=await reads.listSeasons(ctx.ownerId);
   for(const consumer of consumers){
    const seasonField=consumer.fields.find(f=>f.path==='season');
    const owned=seasonField?seasons.filter(s=>typeof seasonField.value==='string'&&norm(s.name)===norm(seasonField.value)):seasons.filter(s=>s.id===ctx.currentSeasonId);
    if(owned.length!==1)return null;
    // Include archived matches in ambiguity detection, never revive one by reuse.
    const hits=products.filter(p=>p.categoryId===owned[0].categoryId&&norm(p.name)===norm(name));
    if(hits.length!==1||hits[0].archivedAt!=null)return null;
    bindings.push({kind:'product',name,id:hits[0].id,categoryId:owned[0].categoryId});
   }
  }
 }
 return {envelope:{outcome:'propose',candidates:retained},bindings,removedCount:removed.length};
}
