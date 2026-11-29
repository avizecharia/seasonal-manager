import { roleNounFollowsName } from './AssistantAction.business-resolver';
describe('roleNounFollowsName (unit)',()=>{
 it.each([
  ['UIQA לקוח שילם','UIQA',true],['UIQA הלקוח שילם','UIQA',true],['UIQA ללקוח שילם','UIQA',true],['UIQA לקוחות שילמו','UIQA',true],
  ['UIQA ספק שילם','UIQA',true],['Fresh ספקים','Fresh',true],['Fresh הספק','Fresh',true],['Fresh לספקים','Fresh',true],
  ['UIQA, לקוח שילם','UIQA',true],['UIQA  לקוח','UIQA',true],['uiqa לקוח','UIQA',true],['UIQA customer paid','UIQA',true],['Fresh suppliers','Fresh',true],
  ['הלקוח UIQA שילם','UIQA',false],['UIQA שילם','UIQA',false],['UIQA לקוח שילם','UIQA לקוח',false],['XUIQA לקוח UIQA שילם','UIQA',false],
  ['UIQAX לקוח','UIQA',false],['UIQA שילם ללקוח','UIQA',false],['',"UIQA",false],['UIQA לקוח','',false],
 ] as const)('%s | %s -> %s',(t,e,exp)=>{expect(roleNounFollowsName(t,e)).toBe(exp);});
});
