import {paymentAmountCurrencyEvidence} from '../Assistant/Actions/AssistantAction.payment-currency';
const f=(value:number,evidence=String(value))=>({path:'amount',value,evidence});
describe('payment same-owned-clause numeric currency evidence',()=>{
 it.each(['50 שקלים','50 שקל','50 ש"ח','50 ₪','50 ILS','50 shekels','50\nשקלים'])('accepts exact adjacent explicit ILS: %s',text=>expect(paymentAmountCurrencyEvidence(f(50),text)).toBe(true));
 it('preserves original full currency evidence',()=>expect(paymentAmountCurrencyEvidence(f(50,'50 שקלים'),'רשום תשלום מלקוח דמה של 50 שקלים בצק')).toBe(true));
 it.each(['50 בלבד','50 ובנפרד 20 שקלים','150 שקלים','50.5 שקלים','50,000 שקלים','50 שקלים או 20 שקלים','50 שקלים וגם 50 שקלים','50 דולר','50 שקלים או 50 דולר','50 EUR ו50 שקלים','50 בצק. הערה: שקלים','50 ו-50 שקלים','50 ו50 שקלים','50 וגם +50 שקלים','50 וגם -50 שקלים','50 והתיאור \"50 שקלים\"','50 והתיאור \"50 ILS\"','50 שקלים ועוד 50','50 שקלים וגם50'])('rejects absent/conflicting/unlinked money: %s',text=>expect(paymentAmountCurrencyEvidence(f(50),text)).toBe(false));
 it('does not use another clause supplied separately',()=>expect(paymentAmountCurrencyEvidence(f(50),'רשום תשלום של 50 בצק')).toBe(false));
 it('does not normalize invented evidence or numeric value',()=>{expect(paymentAmountCurrencyEvidence(f(50,'050'),'050 שקלים')).toBe(false);expect(paymentAmountCurrencyEvidence(f(50,'20'),'20 שקלים')).toBe(false);});
});
