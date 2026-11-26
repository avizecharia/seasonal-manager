import {literalMask} from './AssistantAction.literals';
import {normalizeRequest,READ_REQUEST_FORMS,READ_SEASON_CONTINUATION} from '../Helpers/Assistant.request';
/** Routing only, never authorization or subset execution. Uses the resolver's
 * actual read forms; the unchanged full text must still pass that resolver. */
export function localReadTurn(text:string,lastProviderContent?:string|null,seasonNames:readonly string[]=[]):boolean{
 const visible=literalMask(text);if(visible===null)return false;
 const n=normalizeRequest(visible);
 // Inspect word boundaries to catch mixed requests in either order. Quoted data
 // is masked so a customer's name that happens to be a read phrase is not intent.
 const starts=[0,...[...n.matchAll(/[\s;]+/gu)].map(m=>m.index!+m[0].length)];
 if(starts.some(at=>{const part=n.slice(at),plain=part.startsWith('ו')?part.slice(1):part;return READ_REQUEST_FORMS.some(([prefix])=>plain===prefix||plain.startsWith(prefix+' '));}))return true;
 // Existing pronoun and season continuation grammar belongs to local reads even
 // without state: engine clarifies instead of mutation fallback/model dispatch.
 if(n==='תציג את המלאי שלה'||READ_SEASON_CONTINUATION.test(n))return true;
 if(!lastProviderContent?.startsWith('[request-state:'))return false;
 if(/(?:צור|תיצור|הוסף|תוסיף|עדכן|תעדכן|מחק|בטל|מכרתי|רשום|קניתי|שילמתי|create|update|delete|add|record)/iu.test(visible))return false;
 return /^\d{4}$/u.test(n)||seasonNames.some(name=>normalizeRequest(name)===normalizeRequest(text));
}
