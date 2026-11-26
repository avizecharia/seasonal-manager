import {actionClarificationReply} from './AssistantAction.interpreter';
describe('party clarification copy (scratch candidate)',()=>{
 it('domain ambiguous copy explains role word and quotes, keeps the existing stable prefix and disclosure boundary',()=>{
  const r=actionClarificationReply('domain','ambiguous');
  expect(r).toContain('בדיקות השרת לא אפשרו לאמת התאמה יחידה');expect(r).toContain('מלקוח דנה כהן');expect(r).toContain('לספק אבי לוי');expect(r).toContain('מ"דנה כהן');expect(r).not.toContain('"מלקוח');expect(r).toContain('לא נשמר שינוי עסקי');expect(r).toContain('בלי ההודעות הקודמות');
 });
 it('other categories are unchanged (no party hint)',()=>{
  for(const [o,k] of [['domain','missing'],['domain','unsupported'],['model','ambiguous'],['model','missing'],['model','unsupported']] as const)expect(actionClarificationReply(o,k)).not.toContain('מלקוח דנה כהן');
 });
});
