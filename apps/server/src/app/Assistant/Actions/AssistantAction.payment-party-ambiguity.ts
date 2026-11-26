import type {ActionCandidate} from './AssistantAction.candidate';
import {consumedActionClause} from './AssistantAction.consumption';
import {literalMask} from './AssistantAction.literals';
/** A source-span ambiguity check, not a name resolver. Both owned labels must
 * occupy the SAME visible customer phrase, and both interpretations must consume
 * the original clause under the existing grammar, including amount scaffolding.
 * Exact singleton lookup and explicit named/quoted wording stay unchanged. */
const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
export function ambiguousPaymentCustomerSpan(text:string,ownedNames:readonly string[],candidate:Readonly<ActionCandidate>):boolean{
 const visible=literalMask(text);if(visible===null)return false;
 const names=new Set(ownedNames.map(norm));
 const starts=[...visible.matchAll(/(?:^|\s)מלקוח\s+/gu)];
 for(const start of starts){
  const rest=visible.slice(start.index!+start[0].length);
  for(const name of names){
   if(!name||!names.has(norm('לקוח '+name)))continue;
   // Whitespace normalization is the same exact-label normalization as lookup.
   const words=name.split(' ');let offset=0,matched=true;
   for(let i=0;i<words.length;i++){
    if(i){const gap=rest.slice(offset).match(/^\s+/u);if(!gap){matched=false;break;}offset+=gap[0].length;}
    const word=rest.slice(offset,offset+words[i].length);if(norm(word)!==words[i]){matched=false;break;}offset+=word.length;
   }
   if(!matched||!/^\s/u.test(rest.slice(offset)))continue;
   const short=rest.slice(0,offset),full='לקוח '+short;
   const readings=[short,full].map(value=>({...candidate,fields:candidate.fields.map(f=>f.path==='customer'?{...f,value,evidence:value}:f)}));
   if(readings.every(c=>consumedActionClause(c,text)))return true;
  }
 }
 return false;
}
