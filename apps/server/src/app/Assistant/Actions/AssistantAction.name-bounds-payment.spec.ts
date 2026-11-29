import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';
const f=(path:string,value:string|number|boolean|null,evidence=String(value))=>({path,value,evidence});
let warn:jest.SpyInstance;beforeEach(()=>{warn=jest.spyOn(Logger,'warn').mockImplementation(()=>undefined);});afterEach(()=>warn.mockRestore());
const D=' 50 שקל במזומן בתאריך 2026-11-26';
type K='payment.customer'|'payment.supplier';
const pay=async(t:string,name:string,kind:K='payment.supplier')=>{const role=kind==='payment.customer'?'customer':'supplier';const c=[{kind,fields:[f(role,name),f('method','cash','במזומן'),f('amount',50,'50 שקל'),f('paidAt','2026-11-26')]}];const managed={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(fakeDs(),managed).interpret(t,13,11,233);return r.status;};
const create=async(t:string,name:string)=>{const c=[{kind:'customer.create',fields:[f('name',name)]}];const managed={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;const r:any=await new AssistantActionRouter(fakeDs(),managed).interpret(t,13,11,233);return r.status;};
describe('payment party name bound stops only at the same sentence\'s own amount/method/date words',()=>{
 it('exact unquoted supplier name before amount, method and date is recognized',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm')).toBe('recognized');});
 it('shortened or extended names are still refused',async()=>{
  expect(await pay('שילמתי לספק UIQA ספק Fresh Farm'+D,'Fresh Farm')).toBe('clarification');
  expect(await pay('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm 50')).toBe('clarification');
  expect(await pay('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm 50 שקל')).toBe('clarification');
  expect(await pay('שילמתי לספק UIQA ספק Fresh Farm'+D,'UIQA ספק Fresh Farm במזומן')).toBe('clarification');
 });
 it('a number that is part of the name is not truncated at the bare number',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm 2'+D,'UIQA ספק Fresh Farm')).toBe('clarification');});
 it('a name that itself contains a method, currency or date word cannot be shortened to its first part',async()=>{
  expect(await pay('שילמתי לספק Farm במזומן Ltd'+D,'Farm')).toBe('clarification');
  expect(await pay('שילמתי לספק Gold 5 שקל Ltd'+D,'Gold')).toBe('clarification');
  expect(await pay('שילמתי לספק Farm בתאריך Ltd'+D,'Farm')).toBe('clarification');
  expect(await pay('שילמתי לספק Farm בביט Ltd'+D,'Farm')).toBe('clarification');
 });
 it('customer payments with explicit labels behave the same',async()=>{
  expect(await pay('הלקוח UIQA לקוח שילם'+D,'UIQA לקוח','payment.customer')).toBe('recognized');
 });
 it('non-payment kinds keep the old, wider name span',async()=>{
  expect(await create('צור לקוח בשם UIQA במזומן','UIQA')).toBe('clarification');
  expect(await create('צור לקוח בשם UIQA 50 שקל','UIQA')).toBe('clarification');
 });
});
describe('one boundary token per case (each tail alone ends the name)',()=>{
 it('method word ends the name when it comes first',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm במזומן 50 שקל בתאריך 2026-11-26','UIQA ספק Fresh Farm')).toBe('recognized');});
 it('date word ends the name when it comes first',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm בתאריך 2026-11-26 50 שקל במזומן','UIQA ספק Fresh Farm')).toBe('recognized');});
 it('currency alone ends the name when it comes first',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm 50 שקל במזומן בתאריך 2026-11-26','UIQA ספק Fresh Farm')).toBe('recognized');});
});
describe('documented expectations (final artifact)',()=>{
 it('customer role-label path resolves a prefix value from the full text (not cut() based), documented as recognized',async()=>{expect(await pay('הלקוח UIQA לקוח שילם'+D,'UIQA','payment.customer')).toBe('recognized');});
 it('method word at the very end of text ends the name',async()=>{expect(await pay('בתאריך 2026-11-26 שילמתי 50 שקל לספק UIQA ספק Fresh Farm במזומן','UIQA ספק Fresh Farm')).toBe('recognized');});
 it('date word is only a boundary when followed by whitespace; trailing bare word refuses',async()=>{expect(await pay('שילמתי לספק UIQA ספק Fresh Farm 50 שקל במזומן בתאריך','UIQA ספק Fresh Farm')).toBe('clarification');});
});
describe('currency abbreviations end the name',()=>{
 it.each(['ש"ח','₪','שקלים'])('unit %s alone',async(u)=>{
  const c=[{kind:'payment.supplier' as K,fields:[f('supplier','UIQA ספק Fresh Farm'),f('method','cash','במזומן'),f('amount',50,'50 '+u),f('paidAt','2026-11-26')]}];
  const managed={prepare:async()=>undefined,enabled:()=>true,interpret:async()=>({outcome:'propose',candidates:c})} as never;
  const r:any=await new AssistantActionRouter(fakeDs(),managed).interpret('שילמתי לספק UIQA ספק Fresh Farm 50 '+u+' במזומן בתאריך 2026-11-26',13,11,233);expect(r.status).toBe('recognized');});
});
import { fullExplicitNames } from './AssistantAction.name-bounds';
describe('embedded boundary words are not cut (unit level, name-bound only)',()=>{
 const nb=(n:string,v=n)=>fullExplicitNames({kind:'payment.supplier',fields:[{path:'supplier',value:v,evidence:v}]} as never,'שילמתי לספק '+n+' 50 שקל במזומן בתאריך 2026-11-26');
 it.each(['UIQA במזומנים Farm','UIQA בביטוח Farm','UIQA בתאריכון Farm'])('full name %s kept whole',n=>{expect(nb(n)).toBe(true);});
 it.each(['UIQA במזומנים Farm','UIQA בביטוח Farm','UIQA בתאריכון Farm'])('prefix of %s refused by the name bound',n=>{expect(nb(n,'UIQA')).toBe(false);});
});
