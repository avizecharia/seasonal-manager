import type {ActionCandidate} from './AssistantAction.candidate';
const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/gu,' ');
const noun={customer:'לקוח',supplier:'ספק',product:'מוצר'} as const;
const PAY_TAIL=String.raw`|\d+(?:[.,]\d+)?\s*(?:שקלים|שקל|ש"ח|₪)(?=\s|$)|ב(?:מזומן|צ'ק|שיק|ביט|העברה)(?=\s|$)|בתאריך(?=\s)`;
const SPLIT=(tail:string)=>new RegExp(String.raw`[,;\n]|\s+(?:(?:ו)?(?:צור|הוסף|תוסיף|עדכן|שנה)\s|(?:ה)?טלפון\b|(?:ה)?טלפון(?=\s)|נייד(?=\s)|מייל(?=\s)|אימייל(?=\s)|דוא"ל(?=\s)|בטלפון(?=\s)|במייל(?=\s)|מספק(?=\s)|אצל(?=\s)|בעונה(?=\s)|במחיר(?=\s)|מחיר(?=\s)|עלות(?=\s)|דרגה(?=\s)|קטגוריה(?=\s)|סוג(?=\s)|עם(?=\s)|הוא(?=\s)|של\s+\d${tail})`,'u');
const SPLIT_BASE=SPLIT('');const SPLIT_PAY=SPLIT(PAY_TAIL);
const cut=(s:string,pay=false):string|undefined=>{
 const quoted=/^"([^"\n]{2,100})"(?:\s|$|[,.;])/.exec(s.trim());if(quoted)return norm(quoted[1]);
 const part=s.split(pay?SPLIT_PAY:SPLIT_BASE)[0].replace(/[.]+$/,'').trim();
 return part.length>=2&&part.length<=100?norm(part):undefined;
};
const escaped=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function after(text:string,pattern:RegExp,pay=false){const out:string[]=[];for(const m of text.matchAll(pattern)){const value=cut(text.slice(m.index!+m[0].length),pay);if(value)out.push(value);}return out;}
/** Bind complete explicitly delimited names, not any substring the model cites.
 * Unclear name boundaries are a clarification, never an invented extension.
 * This does not choose or alter a value supplied by the model. */
export function fullExplicitNames(candidate:Readonly<ActionCandidate>,text:string):boolean{
 const pay=candidate.kind==='payment.customer'||candidate.kind==='payment.supplier';
 const entity=candidate.kind.split('.')[0] as keyof typeof noun;
 for(const f of candidate.fields){
  const path=f.path.split('.').at(-1)!;
  if(typeof f.value!=='string'||!['name','supplier','customer','product'].includes(path))continue;
  let spans:string[]=[];
  if(path==='name'&&noun[entity]){
   if(candidate.kind.endsWith('.create')){
    const pattern=new RegExp(`(?:צור|תיצור|ליצור|הוסף|תוסיף|להוסיף|create|add)\\s+(?:(?:לי|בבקשה)\\s+)*(?:${noun[entity]})\\s+(?:(?:חדש|חדשה)\\s+)?(?:בשם\\s+)?`,'giu');spans=after(text,pattern);
   }else spans=after(text,/(?:השם\s+החדש\s+(?:הוא\s+)?|לשם\s+|שם\s+ל[-־]?\s*)/gu);
  }else if(path==='supplier')spans=after(text,/(?:מספק\s+|לספק\s+|אצל\s+)(?:בשם\s+)?/gu,pay);
  else if(path==='customer')spans=after(text,/(?:עבור\s+לקוח\s+(?:בשם\s+)?|[מל]לקוח\s+בשם\s+)/gu,pay);
  else if(path==='product')spans=after(text,/(?:מוצר\s+בשם\s+)/gu);
  // Only enforce extracted boundaries for linked labels when the syntax is
  // explicit. Existing unique-record binding still applies to other wording.
  if(path==='name'&&!spans.length)return false;
  if(spans.length&&!spans.includes(norm(f.value)))return false;
 }
 // Even where syntax differs, a candidate may not shorten an explicit full
 // name into a word-boundary prefix/suffix found inside that named span.
 const explicit=after(text,/בשם\s+/gu,pay);
 const labels=[...candidate.fields.filter(f=>['name','supplier','customer','product'].includes(f.path.split('.').at(-1)!)&&typeof f.value==='string').map(f=>f.value as string),...(candidate.target?[candidate.target.label]:[])];
 for(const label of labels)for(const span of explicit)if(span!==norm(label)&&new RegExp(`(?:^|\\s)${escaped(norm(label))}(?:\\s|$)`,'u').test(span))return false;
 return true;
}
