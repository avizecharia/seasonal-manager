import type {ActionCandidate} from './AssistantAction.candidate';
const clearable:Record<string,string>={
 phone:'(?:טלפון|נייד|phone)',email:'(?:אימייל|מייל|דוא"ל|email)',
 type:'(?:סוג(?:\\s+לקוח)?|type)',species:'(?:מין|species)',grade:'(?:דרגה|grade)',
 purchaseCost:'(?:עלות\\s+(?:ה)?קנייה|מחיר\\s+(?:ה)?קנייה|purchaseCost|purchase cost)',
};
/** A nullable update needs explicit, field-scoped clearing words. A field name
 * or a model-authored null is not permission to erase an owned value. Creates
 * do not erase existing data and remain subject to their own canonical schema.
 */
export function explicitCatalogClears(c:Readonly<ActionCandidate>):boolean{
 if(!c.kind.endsWith('.update'))return true;
 for(const f of c.fields){
  if(f.value!==null)continue;const label=clearable[f.path];if(!label)return false;
  const request=new RegExp('^(?:(?:ת?מחק|מחקי|ת?נקה|נקי|הסר|הסירי|אפס|אפסי|בטל)(?:\\s+את)?\\s+(?:ה)?'+label+'|(?:clear|remove|erase)\\s+'+label+')$','iu');
  if(!request.test(f.evidence.trim()))return false;
 }
 return true;
}
