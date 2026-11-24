import {consumedActionClause,mutationVerbPattern} from './AssistantAction.consumption';
import {explicitCatalogClears} from './AssistantAction.clear-evidence';
import {affirmativeActionText} from './AssistantAction.literals';
import type {ActionCandidate} from './AssistantAction.candidate';
const f=(path:string,value:string|number|boolean|null,evidence=String(value))=>({path,value,evidence});
const sale:ActionCandidate={kind:'sale.create',fields:[f('customer','לקוח דמה'),f('mode','on_spot','במקום'),f('lines.0.product','לולב'),f('lines.0.cartons',1,'1 קרטון')]};
const plain='צור מכירה במקום ללקוח בשם "לקוח דמה" עבור מוצר בשם "לולב" 1 קרטון';
describe('complete bounded mutation clause coverage',()=>{
 it.each([plain,plain.replace(' 1 קרטון',', 1 קרטון')])('accepts the unchanged complete sale: %s',text=>expect(consumedActionClause(sale,text)).toBe(true));
 it.each([' תבדוק אחר כך',' כדי להודיע ללקוח',' במחיר 100 לארגז',' ו3 קרטונים',' ו-3 קרטונים',' 1 קרטון',' מחק לקוח',' תבדוק'])('rejects residual intent/quantity/price %s',suffix=>expect(consumedActionClause(sale,plain+suffix)).toBe(false));
 it('does not let whole-clause evidence swallow unsupported text',()=>{const text=plain+' תבדוק אחר כך';expect(consumedActionClause({...sale,fields:sale.fields.map(x=>x.path==='lines.0.cartons'?{...x,evidence:text}:x)},text)).toBe(false);expect(consumedActionClause({...sale,fields:sale.fields.map(x=>x.path==='customer'?{...x,evidence:text}:x)},text)).toBe(false);});
 it('preserves a price preposition-hyphen rather than treating it as a minus',()=>{const c:ActionCandidate={...sale,fields:[...sale.fields,f('lines.0.overrideBoxPrice',50,'50 לארגז')]};expect(consumedActionClause(c,plain+' ב-50 לארגז')).toBe(true);expect(consumedActionClause(c,plain+' ב-50 לארגז ו3 קרטונים')).toBe(false);});
 it('uses the same kind-specific predicate for financial intent and consumption',()=>{expect(mutationVerbPattern('order.cancel').test('תבטל הזמנה')).toBe(true);expect(mutationVerbPattern('order.pickup').test('הזמנה נאספה')).toBe(true);expect(mutationVerbPattern('check.redeem').test('סמן שיק כנפרע')).toBe(true);expect(mutationVerbPattern('purchase.update').test('עדכן רכישה')).toBe(true);});
 it.each(['אל תבטל הזמנה','אין צורך לבטל הזמנה','אל תפרע שיק','הזמנה לא נאספה','הלקוח לא אסף את ההזמנה','אני לא רוצה שתעדכן הזמנה','אני מבקש שלא תבטל הזמנה','אל תערוך מוצר'])('refuses negative direction without a parallel verb list: %s',text=>expect(affirmativeActionText(text)).toBe(false));
 it('keeps narrowly supported negative attributes, not arbitrary negative commands',()=>{const c:ActionCandidate={kind:'product.update',target:{label:'לולב',evidence:'לולב'},fields:[f('carryOver',false,'לא עובר לעונה הבאה')]};expect(affirmativeActionText('עדכן מוצר "לולב" לא עובר לעונה הבאה',c)).toBe(true);expect(affirmativeActionText('אל תערוך מוצר "לולב" לא עובר לעונה הבאה',c)).toBe(false);});
 it('requires quotes around a command-like negative name',()=>{const c:ActionCandidate={kind:'customer.create',fields:[f('name','לקוח לא לשמור')]};expect(affirmativeActionText('הוסף לקוח בשם לקוח לא לשמור',c)).toBe(false);expect(affirmativeActionText('הוסף לקוח בשם "לקוח לא לשמור"',c)).toBe(true);});
});
describe('explicit nullable update evidence',()=>{
 const c=(path:string,evidence:string):ActionCandidate=>({kind:'product.update',target:{label:'לולב',evidence:'לולב'},fields:[f(path,null,evidence)]});
 it.each(['עלות קנייה','אל תמחק את עלות הקנייה','טלפון','נקה את הטלפון'])('refuses non-clearing/wrong-field evidence %s',evidence=>expect(explicitCatalogClears(c('purchaseCost',evidence))).toBe(false));
 it.each(['נקה את עלות הקנייה','תמחק את עלות קנייה','clear purchaseCost'])('accepts a field-scoped explicit clear: %s',evidence=>expect(explicitCatalogClears(c('purchaseCost',evidence))).toBe(true));
 it('does not pretend null creation erases an existing record',()=>expect(explicitCatalogClears({kind:'product.create',fields:[f('purchaseCost',null,'עלות קנייה')]})).toBe(true));
});
