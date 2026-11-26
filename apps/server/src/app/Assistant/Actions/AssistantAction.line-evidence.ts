import type {ActionCandidate} from './AssistantAction.candidate';
import {literalMask} from './AssistantAction.literals';
/** Multiple product groups need locally paired quantities/prices, not a bag of
 * valid literals elsewhere in the same message. Ambiguous ordering clarifies. */
export function alignedLineEvidence(c:Readonly<ActionCandidate>,text:string):boolean{
 if(!['sale.create','order.create','order.update','purchase.create','purchase.update'].includes(c.kind))return true;
 const products=c.fields.filter(f=>/^lines\.\d+\.product$/u.test(f.path));
 const visible=literalMask(text);if(visible===null)return false;
 const explicit=[...visible.matchAll(/(?:מוצר\s+בשם|product\s+named)\s+/giu)];
 if(explicit.length>products.length)return false;
 if(products.length<2)return true;
 const names=products.map(p=>p.value);if(names.some(v=>typeof v!=='string')||new Set(names).size!==names.length)return false;
 const spans=products.map(f=>{const value=f.value as string,at=text.indexOf(value);return {field:f,at,end:at+value.length,unique:at>=0&&text.indexOf(value,at+1)<0};});
 if(spans.some(p=>!p.unique))return false;spans.sort((a,b)=>a.at-b.at);
 for(let i=0;i<spans.length;i++){
  const own=spans[i],prefix=own.field.path.slice(0,-'product'.length),segment=text.slice(own.end,spans[i+1]?.at??text.length);
  for(const f of c.fields.filter(f=>f.path.startsWith(prefix)&&f.path!==own.field.path))if(!segment.includes(f.evidence))return false;
 }
 return true;
}
