import {fullExplicitNames} from './AssistantAction.name-bounds';
import type {ActionCandidate} from './AssistantAction.candidate';
const c=(kind:ActionCandidate['kind'],name:string):ActionCandidate=>({kind,fields:[{path:'name',value:name,evidence:name}]});
describe('complete explicit entity names',()=>{
 it.each(['customer','supplier','product'] as const)('rejects prefix/suffix shortening for %s creation',entity=>{
  const n={customer:'לקוח',supplier:'ספק',product:'מוצר'}[entity],text=`הוסף ${n} בשם ${n} דמה מוצע טלפון 050-0000000 מייל proposed@example.invalid`;
  expect(fullExplicitNames(c(`${entity}.create`,`${n} דמה`),text)).toBe(false);expect(fullExplicitNames(c(`${entity}.create`,'דמה מוצע'),text)).toBe(false);expect(fullExplicitNames(c(`${entity}.create`,`${n} דמה מוצע`),text)).toBe(true);
 });
 it('binds linked supplier names and whole dependent group without mutating model values',()=>{
  const text='הוסף ספק בשם ספק דמה מוצע ; הוסף מוצר בשם מוצר דמה מוצע מחיר 17 אצל ספק דמה מוצע';
  const exact:ActionCandidate={...c('product.create','מוצר דמה מוצע'),fields:[...c('product.create','מוצר דמה מוצע').fields,{path:'supplier',value:'ספק דמה מוצע',evidence:'ספק דמה מוצע'}]};expect(fullExplicitNames(exact,text)).toBe(true);
  const short={...exact,fields:[exact.fields[0],{path:'supplier',value:'ספק דמה',evidence:'ספק דמה'}]};expect(fullExplicitNames(short,text)).toBe(false);expect(short.fields[1].value).toBe('ספק דמה');
 });
 it('binds explicit full replacement names, refuses partial or unbounded rename',()=>{
  expect(fullExplicitNames(c('customer.update','משה כהן'), 'עדכן את הלקוח לשם משה כהן טלפון 050-0000000')).toBe(true);
  expect(fullExplicitNames(c('customer.update','משה'), 'עדכן את הלקוח לשם משה כהן טלפון 050-0000000')).toBe(false);
  expect(fullExplicitNames(c('customer.update','משה'), 'תעשה משהו בשם הלקוח משה')).toBe(false);
 });
 it('does not split explicitly quoted names on field words or punctuation',()=>{
  expect(fullExplicitNames(c('supplier.create','משה ספק, שותפים'), 'הוסף ספק בשם "משה ספק, שותפים" מייל qa@example.invalid')).toBe(true);
 });
 it('binds explicit full payment party and nested purchase product names without shortening',()=>{
  const pay:ActionCandidate={kind:'payment.customer',fields:[{path:'customer',value:'לקוח דמה',evidence:'לקוח דמה'}]};
  expect(fullExplicitNames(pay,'רשום תשלום מלקוח בשם "לקוח דמה" של 50 שקלים')).toBe(true);
  expect(fullExplicitNames({...pay,fields:[{...pay.fields[0],value:'דמה',evidence:'דמה'}]},'רשום תשלום מלקוח בשם "לקוח דמה" של 50 שקלים')).toBe(false);
  const purchase:ActionCandidate={kind:'purchase.create',fields:[{path:'supplier',value:'ספק דמה',evidence:'ספק דמה'},{path:'lines.0.product',value:'מוצר דמה',evidence:'מוצר דמה'}]};
  expect(fullExplicitNames(purchase,'צור רכישה מספק בשם "ספק דמה" מוצר בשם "מוצר דמה" מחיר 50')).toBe(true);
  expect(fullExplicitNames({...purchase,fields:[purchase.fields[0],{...purchase.fields[1],value:'דמה',evidence:'דמה'}]},'צור רכישה מספק בשם "ספק דמה" מוצר בשם "מוצר דמה" מחיר 50')).toBe(false);
 });
});
