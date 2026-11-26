import {actionClauses} from './AssistantAction.clauses';
import {consumedActionClause} from './AssistantAction.consumption';
import {actionScaffoldWithoutPoliteness,onlyActionPoliteness} from './AssistantAction.politeness';
import {resolveActionCandidates,ActionCandidate} from './AssistantAction.candidate';
const sale:ActionCandidate={kind:'sale.create',fields:[{path:'customer',value:'לקוח דמה',evidence:'לקוח דמה'},{path:'mode',value:'on_spot',evidence:'במקום'},{path:'lines.0.product',value:'לולב',evidence:'לולב'},{path:'lines.0.cartons',value:1,evidence:'1 קרטון'}]};
const text='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב", 1 קרטון';
describe('shared bounded courtesy scaffolding, never user text rewriting',()=>{
 it.each(['נא','אנא','בבקשה','please'])('same bounded token in continuation and consumption: %s',word=>{
  for(const input of [word+' '+text,text+' '+word,text+', '+word,text.replace('1 קרטון',word+' 1 קרטון'),text.replace('1 קרטון','1 קרטון '+word)]){
   expect(actionClauses(input,[sale])).toEqual([input]);expect(consumedActionClause(sale,input)).toBe(true);
  }
 });
 it.each(['בבקשה שלח הודעה','please send message','בבקשה 2 קרטונים','בבקשה מחק לקוח','תודה','בבקשהplease','"בבקשה"'])('does not classify unknown/additional intent as courtesy: %s',suffix=>{
  expect(onlyActionPoliteness(suffix)).toBe(false);expect(actionClauses(text+', '+suffix,[sale])).not.toEqual([text+', '+suffix]);expect(consumedActionClause(sale,text+' '+suffix)).toBe(false);
 });
 it('keeps courtesy words inside quoted literal names and evidence',()=>{
  const c:ActionCandidate={kind:'customer.create',fields:[{path:'name',value:'נא, בבקשה',evidence:'נא, בבקשה'}]};const input='הוסף לקוח בשם "נא, בבקשה", please';
  expect(actionClauses(input,[c])).toEqual([input]);expect(consumedActionClause(c,input)).toBe(true);expect(c.fields[0].value).toBe('נא, בבקשה');
  expect(actionScaffoldWithoutPoliteness('"בבקשה"')).toBe('"בבקשה"');expect(actionClauses(text+' "unfinished',[sale])).toBeNull();
 });
 it('does not turn extra numbers or a second action into scaffold',async()=>{
  const resolve=jest.fn(async()=>[{kind:'sale.create' as const,input:{}}]);
  for(const input of [text+', בבקשה שלח הודעה',text+' בבקשה ו3 קרטונים',text+', בבקשה מחק לקוח']){
   const out=await resolveActionCandidates({outcome:'propose',candidates:[sale]},input,resolve);expect(out.actions).toBeUndefined();
  }
 });
});
