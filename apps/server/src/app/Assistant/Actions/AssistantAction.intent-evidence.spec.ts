import {actionClauses} from './AssistantAction.clauses';
import {affirmativeActionText,literalMask} from './AssistantAction.literals';
import {literalEnumValue} from './AssistantAction.enum-evidence';
import {alignedLineEvidence} from './AssistantAction.line-evidence';
import {wholeNumericEvidence} from './AssistantAction.numeric-evidence';
import type {ActionCandidate} from './AssistantAction.candidate';
const modes={on_spot:['במקום'],on_credit:['בהקפה','בחוב','על חשבון']};
describe('affirmative, local semantic evidence',()=>{
 it.each(['אל תיצור מכירה','לא רשום תשלום','האם ליצור מכירה','מה לעשות עם מכירה'])('does not turn %s into intent',s=>expect(affirmativeActionText(s)).toBe(false));
 it('hides quoted command-like names and closes a quote followed by a period',()=>{expect(affirmativeActionText('צור לקוח בשם "אל תיצור מכירה".')).toBe(true);expect(literalMask('צור לקוח בשם “האם ליצור”.')).not.toBeNull();});
 it('does not select an enum from a negated or conflicting meaning',()=>{expect(literalEnumValue({path:'mode',value:'on_spot',evidence:'במקום'},modes,'לא במקום אלא בהקפה')).toBeUndefined();expect(literalEnumValue({path:'mode',value:'on_spot',evidence:'במקום או בהקפה'},modes,'במקום או בהקפה')).toBeUndefined();expect(literalEnumValue({path:'mode',value:'on_credit',evidence:'בהקפה'},modes,'לא במקום אלא בהקפה')).toBe('on_credit');});
 it('does not take a quantity from a quoted product name or quoted phone',()=>{expect(wholeNumericEvidence(1,'1 קרטון','מוצר בשם "לולב 1 קרטון"')).toBe(false);expect(wholeNumericEvidence(50,'50','טלפון “50”')).toBe(false);});
 it.each(['ב-50 שקלים','ל-50 שקלים'])('does not interpret a preposition hyphen as a minus: %s',text=>{expect(wholeNumericEvidence(50,'50 שקלים',text)).toBe(true);expect(wholeNumericEvidence(-50,'-50 שקלים',text)).toBe(false);});
 it('does not swap quantities across product lines',()=>{
  const text='מוצר בשם "לולב", 2 קרטונים, מוצר בשם "הדס", 1 קרטון';const f=(path:string,value:string|number,evidence=String(value))=>({path,value,evidence});const c:ActionCandidate={kind:'sale.create',fields:[f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון'),f('lines.1.product','הדס'),f('lines.1.cartons',2,'2 קרטונים')]};expect(alignedLineEvidence(c,text)).toBe(false);expect(alignedLineEvidence({...c,fields:c.fields.map(x=>x.path==='lines.0.cartons'?f(x.path,2,'2 קרטונים'):x.path==='lines.1.cartons'?f(x.path,1,'1 קרטון'):x)},text)).toBe(true);
 });
});

it('keeps an unquoted conjunction-bearing name ambiguous, but preserves its quoted form',()=>{const c:ActionCandidate={kind:'customer.create',fields:[{path:'name',value:'לקוח קריאה וכתיבה',evidence:'לקוח קריאה וכתיבה'}]};expect(actionClauses('הוסף לקוח בשם לקוח קריאה וכתיבה',[c])).toHaveLength(2);expect(actionClauses('הוסף לקוח בשם "לקוח קריאה וכתיבה"',[c])).toHaveLength(1);});
it('recognizes affirmative update prepositions without accepting negated status',()=>{const values={active:['פעילה'],draft:['טיוטה']};expect(literalEnumValue({path:'status',value:'active',evidence:'פעילה'},values,'עדכן רכישה לפעילה')).toBe('active');expect(literalEnumValue({path:'status',value:'draft',evidence:'טיוטה'},values,'עדכן הזמנה לטיוטה')).toBe('draft');expect(literalEnumValue({path:'status',value:'active',evidence:'פעילה'},values,'לא לפעילה אלא לטיוטה')).toBeUndefined();});

it.each(['לא רוצה ליצור מכירה','אין צורך ליצור מכירה','בלי ליצור מכירה','לא ליצור מכירה'])('rejects modal/infinitive negation %s',text=>expect(affirmativeActionText(text)).toBe(false));
