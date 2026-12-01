import type {ActionCandidate} from './AssistantAction.candidate';
/** Preserve UTF-16 offsets while hiding quoted data from intent/number scans. */
export function literalMask(text:string):string|null{
 const open:Record<string,string>={'"':'"',"'":"'",'“':'”','„':'”','‘':'’','״':'״'};
 const mask=text.split('');let close:string|undefined;
 for(let i=0;i<text.length;i++){
  const ch=text[i];if(close){mask[i]='_';if(ch===close&&(!text[i+1]||/[\s,.;:!?()]/u.test(text[i+1])))close=undefined;}
  else if(open[ch]&&(i===0||/[\s(:,]/u.test(text[i-1]))){close=open[ch];mask[i]='_';}
 }
 return close?null:mask.join('');
}
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const negativeEnumAttributes:Record<string,readonly string[]>={
 mode:['במקום','בהקפה','על חשבון','בחוב','on_spot','on_credit'],
 status:['טיוטה','פעילה','פעיל','draft','active'],
 type:['רגילה','רגיל','קונסיגנציה','regular','consignment'],
 method:['מזומן','שיק','צק',"צ'ק",'צ׳ק','העברה בנקאית','העברה','ביט','אשראי','cash','check','bank_transfer','bit','card'],
};
/** Mutation clauses must be affirmative. Negation is recognized by its clause
 * polarity, not a second incomplete list of every supported action verb.
 * Only narrow candidate attributes may be negative: false carry-over, or a
 * rejected enum alternative whose selected value is checked by the resolver.
 * Other negative phrasing clarifies, including otherwise valid credit wording.
 */
export function affirmativeActionText(text:string,candidate?:Readonly<ActionCandidate>):boolean{
 let visible=literalMask(text);if(visible===null)return false;
 const politeCreate=!!candidate&&(candidate.kind==='customer.create'||candidate.kind==='supplier.create')&&/^(?:האם\s+)?(?:תוכל|תוכלי|אפשר|יכול|יכולה)(?=\s)/u.test(visible.trimStart())&&!/(?:^|\s)(?:לא|אל|בלי|ללא)(?=\s|$)/u.test(visible);
 if(!politeCreate&&(/^(?:האם|מה|למה|מתי|מדוע|איך|כיצד|whether|did you|why|when|what|how)(?=\s)/iu.test(visible.trimStart())||/\?\s*$/u.test(visible)))return false;
 if(candidate?.fields.some(f=>f.path==='carryOver'&&f.value===false))visible=visible.replace(/(?:^|\s)לא\s+עובר(?:ת|ים|ות)?(?=\s|$)/gu,' ');
 for(const [path,aliases] of Object.entries(negativeEnumAttributes)){
  if(!candidate?.fields.some(f=>f.path===path))continue;
  const attribute=new RegExp('(?:^|\\s)לא\\s+(?:[בל]-?)?(?:'+[...aliases].sort((a,b)=>b.length-a.length).map(escape).join('|')+')(?=\\s|$|[,.;])','giu');
  visible=visible.replace(attribute,' ');
 }
 return !/(?:^|[\s,;(:])(?:ו?ש?לא|אל|בלי|ללא|אין|don't|do not|not|never|without)(?=$|[\s,;:])/iu.test(visible);
}
