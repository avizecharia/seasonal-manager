import {actionClauses} from './AssistantAction.clauses';
import type {ActionCandidate} from './AssistantAction.candidate';
const fields=[{path:'customer',value:'לקוח דמה',evidence:'לקוח דמה'},{path:'mode',value:'on_spot',evidence:'במקום'},{path:'lines.0.product',value:'לולב',evidence:'לולב'},{path:'lines.0.cartons',value:1,evidence:'1 קרטון'}];
const sale:ActionCandidate={kind:'sale.create',fields},original='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
describe('quote-aware clause and consumed data boundaries',()=>{
 it('keeps the original comma quantity and exact source whitespace',()=>{expect(actionClauses(original,[sale])).toEqual([original]);const compact=original.replace(', ', ',');expect(actionClauses(compact,[sale])).toEqual([compact]);});
 it.each([', שלח הודעה',' ושלח הודעה',' והתקשר ללקוח',' והדפס חשבונית',' ותזכיר לי מחר','; send a message','. שלח הודעה',', ארוז את המוצר'])('separates extra intent %s',suffix=>expect(actionClauses(original+suffix,[sale])).toHaveLength(2));
 it('does not use an ignored candidate to bless an unsupported continuation',()=>{expect(actionClauses(original+', 50 שקלים ושלח הודעה',[sale])).not.toHaveLength(1);});
 it('keeps quoted commas and command-like names inside their literal boundary',()=>{const text='צור לקוח בשם "כהן, שלח" וצור ספק בשם "הדפס, מזרח"';const candidates:ActionCandidate[]=[{kind:'customer.create',fields:[{path:'name',value:'כהן, שלח',evidence:'כהן, שלח'}]},{kind:'supplier.create',fields:[{path:'name',value:'הדפס, מזרח',evidence:'הדפס, מזרח'}]}];expect(actionClauses(text,candidates)).toEqual(['צור לקוח בשם "כהן, שלח"','צור ספק בשם "הדפס, מזרח"']);});
 it('refuses unfinished quotes instead of guessing boundaries',()=>expect(actionClauses(original+' "unfinished',[sale])).toBeNull());
 it('merges complete typed purchase amount/packing/price data but not unknown suffixes',()=>{const base='צור רכישה רגילה',text=base+', 2 קרטונים, 10 יחידות בארגז, 100 לארגז';const c:ActionCandidate={kind:'purchase.create',fields:[{path:'lines.0.boxCount',value:2,evidence:'2 קרטונים'},{path:'lines.0.itemsPerBox',value:10,evidence:'10 יחידות בארגז'},{path:'lines.0.boxPrice',value:100,evidence:'100 לארגז'}]};expect(actionClauses(text,[c])).toEqual([text]);expect(actionClauses(text+', 100 לארגז ארוז ושלח',[c])).not.toHaveLength(1);});
 it('does not split decimal commas into additional actions',()=>{const text='צור רכישה, מחיר 1,5 ליחידה';const c:ActionCandidate={kind:'purchase.create',fields:[{path:'lines.0.unitCost',value:1.5,evidence:'1,5 ליחידה'}]};expect(actionClauses(text,[c])).toEqual([text]);});
});
it('consumes typographic phone quotes without erasing quotes inside a field label',()=>{
 const c:ActionCandidate={kind:'customer.create',fields:[{path:'name',value:'כהן',evidence:'כהן'},{path:'phone',value:'050-0000000',evidence:'050-0000000'},{path:'email',value:'x@example.invalid',evidence:'x@example.invalid'}]};const text='צור לקוח בשם "כהן", טלפון “050-0000000”, דוא"ל x@example.invalid';expect(actionClauses(text,[c])).toEqual([text]);
});
