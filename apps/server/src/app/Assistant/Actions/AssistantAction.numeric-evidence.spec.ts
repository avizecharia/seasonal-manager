import {wholeNumericEvidence as matches} from './AssistantAction.numeric-evidence';
describe('whole numeric evidence',()=>{
 it.each([[1,'1 קרטון','1 קרטון'],[50,'50 שקלים','תשלום 50 שקלים'],[-1,'-1 ליחידה','מחיר -1 ליחידה'],[1.5,'1.5 ליחידה','מחיר 1.5 ליחידה'],[1.5,'1,5 ליחידה','מחיר 1,5 ליחידה'],[0,'0 ליחידה','מחיר 0 ליחידה']] as const)('accepts exact whole numeric span %#',(v,e,t)=>expect(matches(v,e,t)).toBe(true));
 it.each([[1,'1 קרטון','11 קרטון'],[1,'1 קרטון','-1 קרטון'],[1,'1 קרטון','11.1 קרטון'],[50,'50 שקלים','150 שקלים'],[50,'50 שקלים','-50 שקלים'],[1,'1,000 שקלים','1,000 שקלים'],[1,'1.000 שקלים','1.000 שקלים'],[1234.56,'1,234.56 שקלים','1,234.56 שקלים'],[1,'1 קרטון 50 שקלים','1 קרטון 50 שקלים']] as const)('rejects substring/sign/decimal/grouping/ambiguous evidence %#',(v,e,t)=>expect(matches(v,e,t)).toBe(false));
 it('can bind a later valid occurrence without accepting an earlier substring',()=>{expect(matches(1,'1 קרטון','11 קרטון ואז 1 קרטון')).toBe(true);});
});
