import type {AssistantAction} from './AssistantAction.contract';
import type {ActionCandidate,ActionCandidateField} from './AssistantAction.candidate';
import type {ActionResolverReads} from './AssistantAction.resolver';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
/** A local parser is not a trusted alternate proposal boundary. Only catalog
 * actions can currently be translated back into the same ID-free
 * candidate contract. The router re-runs the real owned resolver, polarity,
 * exact-value and complete-consumption checks on the CURRENT message only.
 * Other local proposals, null clears and implicit pending values ask
 * for a complete request through the managed path rather than bypassing it.
 */
export async function localCatalogCandidate(actions:AssistantAction[],text:string,owner:number,reads:ActionResolverReads):Promise<ActionCandidate[]|null>{
 if(!actions.length||actions.length>6)return null;const candidates:ActionCandidate[]=[];for(const a of actions){if(!/^(customer|supplier|product)\.(create|update|remove|restore)$/.test(a.kind))return null;
 const input=a.input??{},fields:ActionCandidateField[]=[],candidate:ActionCandidate={kind:a.kind,fields};
 const [entity]=a.kind.split('.');
 if(!a.kind.endsWith('.create')){
  const rows=entity==='customer'?await reads.listCustomers(owner):entity==='supplier'?await reads.listSuppliers(owner):await reads.listProducts(owner);
  const target=rows.find(r=>r.id===a.targetId);if(!target||!text.includes(target.name))return null;candidate.target={label:target.name,evidence:target.name};
 }
 for(const [path,value]of Object.entries(input)){
  if(path==='seasonId'){
   const row=(await reads.listSeasons(owner)).find(r=>r.id===value);if(!row)return null;
   if(text.includes(row.name))fields.push({path:'season',value:row.name,evidence:row.name});continue;
  }
  if(path==='supplierId'&&a.kind==='product.create'){
   const ref=value&&typeof value==='object'&&!Array.isArray(value)?(value as Record<string,unknown>).$ref:undefined;
   const earlier=ref?actions.slice(0,candidates.length).filter(previous=>previous.kind==='supplier.create'&&previous.ref===ref):[];
   const row=earlier.length===1&&typeof earlier[0].input?.name==='string'?{name:earlier[0].input.name}:(await reads.listSuppliers(owner)).find(r=>r.id===value);if(!row||!text.includes(row.name))return null;fields.push({path:'supplier',value:row.name,evidence:row.name});continue;
  }
  if(!['name','phone','email','type','species','grade','basePrice','purchaseCost','alertThreshold','carryOver'].includes(path)||value===null)return null;
  if(typeof value==='string'){
   const evidence=path==='type'?text:value;if(evidence.length>300||!text.includes(evidence))return null;fields.push({path,value,evidence});
  }else if(typeof value==='number'){
   const token=[...text.matchAll(/[+-]?\d+(?:[.,]\d+)*/gu)].map(m=>m[0]).find(e=>wholeNumericEvidence(value,e,text));if(!token)return null;fields.push({path,value,evidence:token});
  }else if(path==='carryOver'&&typeof value==='boolean'){
   const match=text.match(value?/(?<!לא\s)עובר לעונה(?: הבאה)?/u:/לא עובר לעונה(?: הבאה)?/u);if(!match)return null;fields.push({path,value,evidence:match[0]});
  }else return null;
 }
 candidates.push(candidate);
 }return candidates;
}
