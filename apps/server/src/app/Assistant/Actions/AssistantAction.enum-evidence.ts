import type {ActionCandidateField} from './AssistantAction.candidate';
import {literalMask} from './AssistantAction.literals';
const escaped=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function affirmativeValues(text:string,values:Record<string,readonly string[]>):Set<string>{
 const visible=literalMask(text)?.toLowerCase();const result=new Set<string>();if(visible===undefined||visible===null)return result;
 for(const [value,aliases] of Object.entries(values))for(const alias of aliases){const r=new RegExp('(?<![\\p{L}\\p{N}_])(?:[בל]-?)?'+escaped(alias.toLowerCase())+'(?![\\p{L}\\p{N}_])','gu');for(const m of visible.matchAll(r)){const before=visible.slice(0,m.index);if(!/(?:^|\s)(?:לא|בלי|ללא|אין)\s+(?:(?:רוצה|מעוניין|לשלם)\s+)?(?:ב|ל)?$/u.test(before))result.add(value);}}
 return result;
}
/** A selected enum needs one affirmative meaning in both its evidence and its
 * actual clause. Minimal evidence cannot hide a negation/conflicting choice. */
export function literalEnumValue<T extends string>(f:ActionCandidateField|undefined,values:Record<string,readonly string[]>,text:string):T|undefined{
 if(!f||typeof f.value!=='string')return undefined;const own=affirmativeValues(f.evidence,values),source=affirmativeValues(text,values);return own.size===1&&source.size===1&&own.has(f.value)&&source.has(f.value)?f.value as T:undefined;
}
