import {israelDayAnchor} from '../../Shared/Helpers/BusinessDate.helpers';
import {affirmativeActionText} from './AssistantAction.literals';
import {isDeepStrictEqual} from 'util';
import type {AssistantAction} from './AssistantAction.contract';

interface Named {id:number;name:string}
interface Context {customers:Named[];suppliers:Named[];products:Named[];now:number}
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const copy=(a:AssistantAction[])=>JSON.parse(JSON.stringify(a)) as AssistantAction[];
const numeric='(?<value>\\d+(?:[.,]\\d+)?)';
const cash='(?:שקל|שקלים|שח|ש"ח|₪)';
/** Finite whole-message correction grammar. The expected delta is reconstructed
 * independently and must equal the complete local-parser result. A name that
 * happens to contain another field/method cannot introduce an extra change.
 * Unmatched words, negation, another request or a second correction fail closed.
 */
export function wholeLocalCorrection(text:string,previous:AssistantAction[],next:AssistantAction[],c:Context):boolean{
 if(!affirmativeActionText(text.replace(/^לא,\s*/u,'')))return false;
 const same=(expected:AssistantAction[])=>isDeepStrictEqual(expected,next);
 const pattern=(source:string)=>new RegExp('^(?:לא,\\s*)?'+source+'[.!]?$','u');
 const value=(source:string)=>pattern(source).exec(text)?.groups?.value;
 const named=(a:AssistantAction)=>{
  const i=a.input??{};const all=[...c.customers.filter(r=>r.id===i.customerId),...c.suppliers.filter(r=>r.id===i.supplierId),...(a.kind.startsWith('product.')?c.products.filter(r=>r.id===a.targetId):[]),...(a.kind.startsWith('customer.')?c.customers.filter(r=>r.id===a.targetId):[]),...(a.kind.startsWith('supplier.')?c.suppliers.filter(r=>r.id===a.targetId):[])];
  if(typeof i.name==='string'&&/^(customer|supplier)\.create$/.test(a.kind))all.push({id:0,name:i.name});
  const names=all.map(r=>escape(r.name.toLowerCase())).flatMap(n=>[n,'"'+n+'"']);return names.length?'(?:\\s+של\\s+(?:'+names.join('|')+'))?':'';
 };
 for(let index=0;index<previous.length;index++){
  const a=previous[index],who=named(a);
  const scalar=(field:string,raw:string|undefined,convert:(s:string)=>unknown=s=>s)=>{if(raw===undefined)return false;const expected=copy(previous);expected[index].input={...expected[index].input,[field]:convert(raw)};return same(expected);};
  if(/^payment\.(customer|supplier)$/.test(a.kind)){
   if(scalar('amount',value('(?:ה?סכום'+who+'\\s*(?:הוא\\s*|ל-?\\s*)?)?'+numeric+'\\s*'+cash),s=>Number(s.replace(',','.'))))return true;
   const methods:[string,string][]=[['מזומן|קאש','cash'],["צ'?ק|שיק",'check'],['העברה(?: בנקאית)?|בנקאית','bank_transfer'],['ביט','bit'],['אשראי|כרטיס(?: אשראי)?','card']];
   for(const [alias,method]of methods){const m=pattern('(?:(?:תשנה|שנה)\\s+|ה?שיטה'+who+'\\s*(?:היא\\s*|ל-?\\s*)?)?(?:ב|ל)?(?:'+alias+')(?:\\s+(?:לתאריך|לפירעון)\\s+(?<date>\\d{1,2}[./]\\d{1,2}(?:[./]\\d{2,4})?))?').exec(text);if(!m)continue;
    const expected=copy(previous);const input:Record<string,unknown>={...a.input,method};if(method!=='check')delete input.dueDate;
    else {const date=m.groups?.date;if(!date)continue;const parts=date.split(/[./]/).map(Number);let year=parts[2]??new Date(israelDayAnchor(c.now)).getUTCFullYear();if(year<100)year+=2000;const due=Date.UTC(year,parts[1]-1,parts[0]),check=new Date(due);if(check.getUTCFullYear()!==year||check.getUTCMonth()!==parts[1]-1||check.getUTCDate()!==parts[0])continue;input.dueDate=due;}
    expected[index].input=input;if(same(expected))return true;
   }
  }
  if(/^(customer|supplier)\.(create|update)$/.test(a.kind)){
   if(scalar('phone',value('(?:ה?טלפון|נייד)'+who+'\\s*(?:הוא\\s*|ל-?\\s*)?(?<value>\\+?\\d[\\d-]{6,17}\\d)')))return true;
   if(scalar('email',value('(?:(?:ה?מייל|אימייל|דוא"ל)'+who+'\\s*(?:הוא\\s*|ל-?\\s*)?)?(?<value>[^\\s@"]+@[^\\s@"]+\\.[^\\s@"]+)')))return true;
  }
  if(/^product\.(create|update)$/.test(a.kind)&&scalar('basePrice',value('מחיר(?: מכירה)?'+who+'\\s*(?:הוא\\s*|ל-?\\s*)?'+numeric+'(?:\\s*'+cash+')?'),s=>Number(s.replace(',','.'))))return true;
  if(a.kind==='purchase.create'||a.kind==='order.create'&&a.input?.mode==='pre_order'){
   const raw=value('(?:ה?סטטוס'+who+'\\s*(?:הוא\\s*|ל-?\\s*)?)?(?<value>טיוטה|פעיל|פעילה)');
   if(scalar('status',raw,s=>s==='טיוטה'?'draft':'active'))return true;
  }
  if(a.kind==='purchase.create'&&Array.isArray(a.input?.lines))for(let line=0;line<a.input.lines.length;line++){
   const inputLine=(a.input.lines as Record<string,unknown>[])[line],product=c.products.find(p=>p.id===inputLine.productId);if(!product)continue;
   const name=escape(product.name.toLowerCase()),raw=value('(?:(?:'+name+'|"'+name+'")\\s+)?(?<value>\\d+)\\s*(?:קרטונים|קרטון|ארגזים|ארגז)');if(raw===undefined)continue;
   const expected=copy(previous);(expected[index].input!.lines as Record<string,unknown>[])[line].boxCount=Number(raw);if(same(expected))return true;
  }
 }
 return false;
}
