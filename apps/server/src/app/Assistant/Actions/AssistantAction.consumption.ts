import {ACTION_POLITENESS_WORDS} from './AssistantAction.politeness';
import {CUSTOMER_TYPE_LABELS} from '@seasonal-manager/shared-types';
import type {ActionCandidate} from './AssistantAction.candidate';
import {explicitCatalogClears} from './AssistantAction.clear-evidence';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const verbs=(kind:string)=>kind.endsWith('.create')?'צור|תיצור|ליצור|הוסף|תוסיף|להוסיף|קניתי|הזמן|רשום|מכרתי|create|add|record'
 :kind.endsWith('.update')?'ערוך|תערוך|לערוך|עדכן|תעדכן|לעדכן|שנה|תשנה|לשנות|שינוי|edit|update|change'
 :kind.endsWith('.remove')||kind.endsWith('.cancel')?'מחק|תמחק|למחוק|בטל|תבטל|לבטל|הסר|תסיר|להסיר|delete|remove|cancel'
 :kind.endsWith('.restore')?'שחזר|תשחזר|לשחזר|restore'
 :kind.endsWith('.activate')?'הפעל|תפעיל|להפעיל|פעיל|פעילה|activate'
 :kind.endsWith('.pickup')?'נאספה|נאסף|נאספו|אסף|אספה|מסור|נמסר|pickup|picked\\s+up'
 :kind==='check.redeem'?'פרע|תפרע|לפרוע|נפרע|נפרעה|פירעון|redeem|cleared'
 :kind==='season.close'?'סגור|תסגור|לסגור|סגירה|סגירת|close'
 :'רשום|תרשום|לרשום|תעד|לתעד|קיבלתי|קיבלנו|שילמתי|שילם|שילמה|שילמו|record|paid';
export function mutationVerbPattern(kind:string,global=false):RegExp{return new RegExp('(?<![\\p{L}\\p{N}_])(?:[שכ])?(?:'+verbs(kind)+')(?![\\p{L}\\p{N}_])',global?'giu':'iu');}
const enumAliases:Record<string,readonly string[]>={
 mode:['במקום','בהקפה','על חשבון','בחוב','on_spot','on_credit'],
 status:['טיוטה','פעיל','פעילה','draft','active'],
 method:['מזומן','שיק','צק',"צ'ק",'צ׳ק','העברה בנקאית','העברה','ביט','אשראי','cash','check','bank_transfer','bit','card'],
 type:['רגיל','רגילה','קונסיגנציה','regular','consignment',...Object.keys(CUSTOMER_TYPE_LABELS),...Object.values(CUSTOMER_TYPE_LABELS).flatMap(s=>[s,...s.split('/'),s.replace(/^לקוח\s+/u,'')])],
};
const nouns:Record<string,string>={customer:'לקוח לקוחה לקוחות customer',supplier:'ספק ספקית ספקים supplier',product:'מוצר מוצרים product',sale:'מכירה מכירות sale',order:'הזמנה הזמנות order',purchase:'רכישה רכישות purchase',payment:'תשלום תשלומים payment',check:"צק שיק צ׳ק צ'ק check",season:'עונה עונת season'};
const fields:Record<string,string>={
 name:'שם חדש חדשה החדש החדשה name',phone:'טלפון נייד phone',email:'מייל אימייל email',
 customer:nouns.customer,supplier:nouns.supplier,season:nouns.season,
 product:nouns.product,cartons:'קרטון קרטונים ארגז ארגזים carton cartons box boxes',boxCount:'קרטון קרטונים ארגז ארגזים carton cartons box boxes',
 itemsPerBox:'יחידות יחידה ארגז קרטון units items per box carton',
 unitCost:'עלות מחיר יחידה יחידות unit cost price per unit',boxPrice:'עלות מחיר ארגז קרטון cost price per box carton',
 overridePrice:'מחיר יחידה יחידות price per unit',overrideBoxPrice:'מחיר ארגז קרטון price per box carton',
 basePrice:'מחיר בסיס מכירה base price',purchaseCost:'עלות מחיר קנייה קניה purchase cost',alertThreshold:'סף התראה התראת מלאי alert threshold',
 consignmentPercent:'אחוז אחוזים עמלה percent percentage',amount:'של סכום תשלום amount',
 paidAt:'תאריך date on',dueDate:'תאריך פירעון לתאריך due',status:'מצב סטטוס status',type:'סוג הוא type',method:'שיטה באמצעות בשיטת method',mode:'מצב mode',
 carryOver:'לא עובר עוברת עוברים עוברות עונה הבאה עונות בין carry over',species:'מין species',grade:'דרגה grade',
};
/** Bounded coverage grammar, not unrestricted-language understanding. Called
 * only after the domain resolver accepted this candidate. It consumes literal
 * values, one kind-specific action predicate and known field scaffolding.
 * Arbitrary model evidence never consumes a whole clause. Any residual word,
 * number, quote or second action predicate makes the complete group clarify.
 */
export type BindingSub='target_literal'|'string_literal'|'numeric_whole'|'numeric_digits'|'numeric_span'|'clear_evidence'|'verb_count'|'residual_token';
export type BindingWhy={sub:BindingSub;path?:string};
export function consumedActionClause(c:Readonly<ActionCandidate>,text:string):boolean{return consumedActionClauseWhy(c,text)===null;}
/** Same decision as consumedActionClause, plus a CLOSED reason: a sub-code and, when a field is the cause, that field's path.
 * Neither ever contains a value, an evidence string or any user text. */
export function consumedActionClauseWhy(c:Readonly<ActionCandidate>,text:string):BindingWhy|null{
 let why:BindingWhy|null=null;const no=(sub:BindingSub,path?:string):false=>{why={sub,...(path!==undefined?{path}:{})};return false;};
 return consumedImpl(c,text,no)?null:(why as BindingWhy|null)??{sub:'residual_token'};
}
function consumedImpl(c:Readonly<ActionCandidate>,text:string,no:(sub:BindingSub,path?:string)=>false):boolean{
 const mask=text.split('');const blank=(at:number,end:number)=>{for(let i=at;i<end;i++)mask[i]=' ';};
 const pairs:Record<string,string>={'"':'"',"'":"'",'“':'”','„':'”','‘':'’','״':'״'};
 const literal=(value:string)=>{let at=text.indexOf(value);while(at>=0){if(mask.slice(at,at+value.length).some(ch=>ch!==' ')){blank(at,at+value.length);if(pairs[text[at-1]]&&pairs[text[at-1]]===text[at+value.length]){blank(at-1,at);blank(at+value.length,at+value.length+1);}return true;}at=text.indexOf(value,at+1);}return false;};
 if(c.target&&!literal(c.target.label))return no('target_literal','$target');
 let clearIntent=false;
 for(const f of c.fields){
  if(f.value===null){if(c.kind.endsWith('.update')){if(!explicitCatalogClears(c)||!literal(f.evidence))return no('clear_evidence',f.path);clearIntent=true;}continue;}
  if(typeof f.value==='string'&&!enumAliases[f.path]){if(!literal(f.value))return no('string_literal',f.path);continue;}
  if(typeof f.value!=='number')continue;
  if(!wholeNumericEvidence(f.value,f.evidence,text))return no('numeric_whole',f.path);
  const n=[...f.evidence.matchAll(/[+-]?\d+(?:[.,]\d+)*/gu)];if(n.length!==1)return no('numeric_digits',f.path);
  let at=text.indexOf(f.evidence),found=false;
  while(at>=0){const start=at+n[0].index!,end=start+n[0][0].length;if(mask.slice(start,end).some(ch=>ch!==' ')){blank(start,end);found=true;break;}at=text.indexOf(f.evidence,at+1);}
  if(!found)return no('numeric_span',f.path);
 }
 let remaining=mask.join('');
 for(const path of new Set(c.fields.map(f=>f.path))){const aliases=enumAliases[path];if(!aliases)continue;const r=new RegExp('(?<![\\p{L}\\p{N}_])(?:[בל]-?)?(?:'+[...new Set(aliases)].sort((a,b)=>b.length-a.length).map(escape).join('|')+')(?![\\p{L}\\p{N}_])','giu');remaining=remaining.replace(r,' ');}
 const predicate=mutationVerbPattern(c.kind,true);const actions=[...remaining.matchAll(predicate)];if(actions.length!==1&&!(actions.length===0&&clearIntent))return no('verb_count');remaining=remaining.replace(predicate,' ');
 const entity=c.kind.split('.')[0];const vocabulary=['את של עם עבור בשם אצל על ידי כל חדש חדשה זה זו אני רוצה ב ל מ from for named of to a an the all whole',nouns[entity]??'',...ACTION_POLITENESS_WORDS];
 if(c.kind==='sale.create'||c.kind.startsWith('order.')||c.kind==='payment.customer')vocabulary.push(nouns.customer);
 vocabulary.push('האם תוכל תוכלי יכול יכולה אפשר לי');
 if(c.kind.startsWith('purchase.')||c.kind==='payment.supplier')vocabulary.push(nouns.supplier);
 if(c.kind==='check.redeem')vocabulary.push(nouns.customer,nouns.supplier,'סמן סימון');
 if(c.kind.endsWith('.pickup'))vocabulary.push('סמן סימון');
 if(c.kind==='season.close')vocabulary.push('מלאי המלאי inventory');
 if(c.fields.some(f=>f.path.startsWith('lines.')))vocabulary.push('שורות שורה lines line');
 if(c.fields.some(f=>typeof f.value==='number'))vocabulary.push('שקל שקלים שח ILS shekel shekels');
 for(const f of c.fields){vocabulary.push(fields[f.path.split('.').at(-1)!]??'');if(enumAliases[f.path])vocabulary.push('לא אלא');}
 const allowed=new Set(vocabulary.join(' ').toLowerCase().split(/\s+/u));
 remaining=remaining.replace(/ש"ח|דוא"ל/gu,' ');
 const tokens=remaining.match(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s,.;:!()%₪+\-\/]/gu)??[];
 return tokens.every(token=>{const word=token.toLowerCase();if(allowed.has(word))return true;for(const prefix of ['ו','ב','ל','מ','כ','ש','ה','ול','וב','ומ','וה','של','שה'])if(word.startsWith(prefix)&&allowed.has(word.slice(prefix.length)))return true;return false;});
}
