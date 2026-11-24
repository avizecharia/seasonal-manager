import {wholeLocalCorrection} from './AssistantAction.local-correction';
const context={customers:[{id:1,name:'דוד לוי'}],suppliers:[{id:2,name:'ספק דמה'}],products:[{id:3,name:'מוצר דמה'}],now:Date.UTC(2026,10,22)};
const payment:any={kind:'payment.customer',input:{seasonId:1,customerId:1,amount:20,method:'cash',paidAt:Date.UTC(2026,10,21)}};
const contact:any={kind:'customer.create',input:{name:'לקוח חדש'}};
const product:any={kind:'product.update',targetId:3,input:{basePrice:20}};
const purchase:any={kind:'purchase.create',input:{seasonId:1,supplierId:2,type:'regular',status:'draft',lines:[{productId:3,boxCount:2,itemsPerBox:10,unitCost:3}]}};
const patch=(a:any,fields:any)=>({...a,input:{...a.input,...fields}});
describe('whole-message local correction and independent exact delta',()=>{
 it.each([
 ['לא, הסכום הוא 30 שקל',payment,patch(payment,{amount:30})],
 ['הסכום של דוד לוי 30 שקל',payment,patch(payment,{amount:30})],
 ['באשראי',payment,patch(payment,{method:'card'})],
 ['מייל edit@example.invalid',contact,patch(contact,{email:'edit@example.invalid'})],
 ['טלפון 0501234567',contact,patch(contact,{phone:'0501234567'})],
 ['מחיר 30',product,patch(product,{basePrice:30})],
 ['פעילה',purchase,patch(purchase,{status:'active'})],
 ['מוצר דמה 8 קרטונים',purchase,patch(purchase,{lines:[{productId:3,boxCount:8,itemsPerBox:10,unitCost:3}]})],
 ])('accepts an exact single correction: %s',(text,a,b)=>expect(wholeLocalCorrection(text,[a],[b],context)).toBe(true));
 it.each([
 ['אל תשנה הסכום 30 שקל',payment,patch(payment,{amount:30})],
 ['הסכום 30 שקל תבדוק אחר כך',payment,patch(payment,{amount:30})],
 ['הסכום -30 שקל',payment,patch(payment,{amount:30})],
 ['לא במזומן',payment,payment],
 ['טלפון 0501234567 תבדוק אחר כך',contact,patch(contact,{phone:'0501234567'})],
 ['מייל edit@example.invalid וגם הודעה',contact,patch(contact,{email:'edit@example.invalid'})],
 ['מחיר 30 אל תעדכן',product,patch(product,{basePrice:30})],
 ['לא פעילה',purchase,patch(purchase,{status:'active'})],
 ['לא מוצר דמה 8 קרטונים',purchase,patch(purchase,{lines:[{productId:3,boxCount:8,itemsPerBox:10,unitCost:3}]})],
 ['הסכום הוא 30 שקל',payment,patch(payment,{amount:30,method:'card'})],
 ['טלפון 0501234567',contact,patch(contact,{phone:'0501234567',email:'extra@example.invalid'})],
 ])('rejects an incomplete, opposite or extra delta: %s',(text,a,b)=>expect(wholeLocalCorrection(text,[a],[b],context)).toBe(false));
});

 describe('independent correction date roundtrip',()=>{
  it.each([[31,2,2027],[29,2,2027],[31,4,2027],[1,13,2027],[0,1,2027]])('refuses rolled date %s/%s/%s',(day,month,year)=>{const next=patch(payment,{method:'check',dueDate:Date.UTC(year,month-1,day)});expect(wholeLocalCorrection('תשנה לצק לתאריך '+day+'/'+month+'/'+year,[payment],[next],context)).toBe(false);});
  it('accepts leap day without changing the explicit date',()=>{expect(wholeLocalCorrection('תשנה לצק לתאריך 29/02/2028',[payment],[patch(payment,{method:'check',dueDate:Date.UTC(2028,1,29)})],context)).toBe(true);});
  it('anchors an omitted year to the Jerusalem business year',()=>{expect(wholeLocalCorrection('תשנה לצק לתאריך 1/1',[payment],[patch(payment,{method:'check',dueDate:Date.UTC(2027,0,1)})],{...context,now:Date.parse('2026-12-31T22:30:00Z')})).toBe(true);});
 });
