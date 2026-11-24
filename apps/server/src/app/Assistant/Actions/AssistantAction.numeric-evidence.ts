import {literalMask} from './AssistantAction.literals';
/** Bind one numeric value to one whole, unambiguous numeric token in the new
 * message. Substring evidence cannot turn 11, -1 or 11.1 into positive 1.
 * Grouped/three-decimal forms need clarification rather than a locale guess. */
function tokens(text:string,quoted=false){
 const visible=quoted?literalMask(text):text;if(visible===null)return [];
 return [...visible.matchAll(/[+-]?\d+(?:[.,]\d+)*/gu)].map(m=>{const prep=m[0].startsWith('-')&&/[בל]/u.test(text[m.index!-1]??'')&&(m.index===1||/[\s,;(:]/u.test(text[m.index!-2]??''));return {at:m.index!+(prep?1:0),end:m.index!+m[0].length,literal:prep?m[0].slice(1):m[0]};});
}
export function wholeNumericEvidence(value:number,evidence:string,message:string):boolean{
 if(!Number.isFinite(value))return false;
 const own=tokens(evidence);if(own.length!==1)return false;
 const n=own[0];
 if(!/^[+-]?\d+(?:[.,]\d+)?$/u.test(n.literal)||/^[+-]?\d{1,3}[.,]\d{3}$/u.test(n.literal)||Number(n.literal.replace(',','.'))!==value)return false;
 const source=tokens(message,true);let offset=message.indexOf(evidence);
 while(offset>=0){if(source.some(t=>t.at===offset+n.at&&t.end===offset+n.end&&t.literal===n.literal))return true;offset=message.indexOf(evidence,offset+1);}
 return false;
}
