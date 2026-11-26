import {actionScaffoldWithoutPoliteness,onlyActionPoliteness} from './AssistantAction.politeness';
import {literalMask} from './AssistantAction.literals';
import type {ActionCandidate} from './AssistantAction.candidate';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
const number=/[+-]?\d+(?:[.,]\d+)*/gu;
const enumWords:Record<string,readonly string[]>={mode:['במקום','בהקפה','על חשבון','בחוב','on_spot','on_credit'],status:['טיוטה','פעיל','פעילה','draft','active'],type:['רגיל','רגילה','קונסיגנציה','regular','consignment'],method:['מזומן','שיק','צק',"צ'ק",'צ׳ק','העברה','העברה בנקאית','ביט','אשראי','cash','check','bank_transfer','bit','card']};
const scaffold:Record<string,RegExp>={
 cartons:/^(?:(?:קרטונים|קרטון|ארגזים|ארגז|cartons?|boxes?)\s*)$/iu,
 boxCount:/^(?:(?:קרטונים|קרטון|ארגזים|ארגז|cartons?|boxes?)\s*)$/iu,
 itemsPerBox:/^(?:(?:יחידות|יח')\s*(?:בארגז|בקרטון)|units?\s+per\s+(?:box|carton))$/iu,
 unitCost:/^(?:(?:מחיר|במחיר|עלות)\s*)?(?:(?:ש"ח|שח|שקלים|שקל|₪|ILS)\s*)?(?:ליחידה|per unit)$/iu,
 boxPrice:/^(?:(?:מחיר|במחיר|עלות)\s*)?(?:(?:ש"ח|שח|שקלים|שקל|₪|ILS)\s*)?(?:לארגז|לקרטון|per box|per carton)$/iu,
 overridePrice:/^(?:(?:מחיר|במחיר)\s*)?(?:(?:ש"ח|שח|שקלים|שקל|₪|ILS)\s*)?(?:ליחידה|per unit)$/iu,
 overrideBoxPrice:/^(?:(?:מחיר|במחיר)\s*)?(?:(?:ש"ח|שח|שקלים|שקל|₪|ILS)\s*)?(?:לארגז|לקרטון|per box|per carton)$/iu,
 amount:/^(?:(?:סכום|תשלום|amount)\s*)?(?:ש"ח|שח|שקלים|שקל|₪|ILS|shekels?)$/iu,
 consignmentPercent:/^(?:(?:אחוז|אחוזים|עמלה|אחוז עמלה)\s*)?(?:אחוז|אחוזים|%)?$/u,
 basePrice:/^(?:מחיר בסיס|במחיר בסיס|base price)\s*(?:ש"ח|שח|שקלים|שקל|₪|ILS)?$/iu,
 purchaseCost:/^(?:עלות קנייה|מחיר קנייה|עלות|purchase cost)\s*(?:ש"ח|שח|שקלים|שקל|₪|ILS)?$/iu,
 alertThreshold:/^(?:סף התראה|alert threshold)$/iu,
};
const stringScaffold:Record<string,RegExp>={name:/^(?:שם|השם|שם חדש|השם החדש)?$/u,product:/^(?:(?:עבור\s+)?מוצר\s+(?:בשם)?|של\s+מוצר)?$/u,customer:/^(?:(?:עבור\s+)?לקוח\s+(?:בשם)?|ללקוח\s+(?:בשם)?)?$/u,supplier:/^(?:(?:מ|ל)?ספק\s+(?:בשם)?)?$/u,phone:/^(?:טלפון|נייד|בטלפון|phone)?$/iu,email:/^(?:מייל|אימייל|דוא"ל|במייל|email)?$/iu,paidAt:/^(?:בתאריך|תאריך|מיום|on)?$/iu,dueDate:/^(?:תאריך פירעון|לפירעון|לתאריך|due)?$/iu,season:/^(?:בעונה|עונה|season)?$/iu};
/** A comma can continue data only when a candidate value and its entire field
 * scaffold consume the part. Merely finding a name/number is insufficient. */
function dataContinuation(part:string,candidates:readonly ActionCandidate[]):boolean{
 if(onlyActionPoliteness(part))return true;
 const scaffoldMatches=(pattern:RegExp|undefined,rest:string)=>{const clean=actionScaffoldWithoutPoliteness(rest);return clean!==null&&!!pattern?.test(clean);};
 for(const c of candidates)for(const f of c.fields){
  const path=f.path.split('.').at(-1)!;let rest:string|undefined;
  if(typeof f.value==='number'){
   if(!wholeNumericEvidence(f.value,f.evidence,part))continue;
   const found=[...part.matchAll(number)];if(found.length!==1)continue;
   rest=part.slice(0,found[0].index)+part.slice(found[0].index!+found[0][0].length);
   if(scaffoldMatches(scaffold[path],rest))return true;
  }else if(typeof f.value==='string'){
   if(enumWords[path]){if(!enumWords[path].includes(f.evidence)||!part.includes(f.evidence))continue;rest=part.replace(f.evidence,'').trim();if(scaffoldMatches(/^(?:מצב|במצב|סוג|מסוג|בשיטת|באמצעות)?$/u,rest))return true;continue;}
   const at=part.indexOf(f.value);if(at<0)continue;let left=part.slice(0,at),right=part.slice(at+f.value.length);if(/["'“„‘״]$/u.test(left)&&/^["'”’״]/u.test(right)){left=left.slice(0,-1);right=right.slice(1);}rest=(left+right).trim();if(scaffoldMatches(stringScaffold[path],rest))return true;
  }
 }
 return false;
}
/** Quotes are data boundaries; punctuation inside a named value is not syntax.
 * Numeric decimal separators are not clause boundaries. Unclosed quotes refuse. */
export function actionClauses(text:string,candidates:readonly ActionCandidate[]):string[]|null{
 const visible=literalMask(text);if(visible===null)return null;const boundaries:{start:number;end:number;comma:boolean}[]=[];
 // Supported and common unsupported imperative boundaries are independent of
 // model claims. Every unquoted comma is also checked by full consumption.

 const pattern=new RegExp('[;\\n]+|,|[.!?](?=\\s)|\\s+(?:ואז|ואחר כך|ובנוסף|וגם|and then|then)\\s+|\\s+ו(?=\\p{L})|\\s+(?=(?:שלח|תשלח|התקשר|תתקשר|הדפס|תדפיס|תזכיר|הזכר|send|call|print|remind|email|export)(?:\\s|$))','giu');
 const nameStarts=new Set<number>();for(const c of candidates){const evs=[...(c.target?[c.target.evidence]:[]),...c.fields.filter(f=>typeof f.value==='string'&&['name','customer','supplier','product'].includes(f.path.split('.').at(-1)!)).map(f=>f.evidence)];for(const e of evs){if(!e.startsWith('ו'))continue;for(let i=text.indexOf(e);i>=0;i=text.indexOf(e,i+1))nameStarts.add(i);}}
 for(const m of visible.matchAll(pattern)){if(/^\s+ו$/u.test(m[0])&&nameStarts.has(m.index!+m[0].length-1))continue;if(m[0]===','&&/\d/u.test(text[m.index!-1]??'')&&/\d/u.test(text[m.index!+1]??''))continue;boundaries.push({start:m.index!,end:m.index!+m[0].length,comma:m[0]===','||/\s+ו$/u.test(m[0])});}
 const clauses:string[]=[];const starts:number[]=[];let start=0,priorComma=false;
 for(const b of [...boundaries,{start:text.length,end:text.length,comma:false}]){const part=text.slice(start,b.start).trim();if(part){if(priorComma&&clauses.length&&dataContinuation(part,candidates))clauses[clauses.length-1]=text.slice(starts[starts.length-1],b.start).trim();else{starts.push(start);clauses.push(part);}}start=b.end;priorComma=b.comma;}
 return clauses;
}
