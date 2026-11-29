import {readFileSync} from 'fs';
import {join} from 'path';
import {GENERAL_ACTION_QUALIFICATION_CAP} from './AssistantAction.interpreter';

/** Source scan of the two general-lane scope literals in the registration. The model-scope route must ask for exactly the general
 * cap. The single-diagnostic allowance route is capped at one call by its own constants (the interpreter rejects any larger
 * maxCalls on that route), so its literal must stay 1 whatever the general cap is. A scope literal that drifts is otherwise
 * invisible to the behavioral tests, since only the model-scope route is exercised there. */
describe('registration scope literals keep their call caps consistent',()=>{
  const src=readFileSync(join(__dirname,'AssistantAction.registration.ts'),'utf8');
  const caps=(tail:string)=>[...src.matchAll(new RegExp('maxCalls:(\\d+),conversations:\\[i\\.conversationId\\],syntheticPayloads:'+tail,'g'))].map(m=>Number(m[1]));
  it('model-scope route: exactly one literal, equal to the general cap',()=>{expect(caps('\\[payload\\]')).toEqual([GENERAL_ACTION_QUALIFICATION_CAP]);});
  it('single-diagnostic allowance route: exactly one literal, equal to its own cap of 1',()=>{expect(caps('\\[JSON\\.stringify\\(\\{message:i\\.text\\}\\)\\],diagnosticAllowance')).toEqual([1]);});
  it('no other general-lane literal with a conversation list exists besides those two and the real-action one',()=>{
    const all=[...src.matchAll(/maxCalls:(\d+),conversations:\[i\.conversationId\]/g)].map(m=>Number(m[1])).sort((a,b)=>a-b);
    expect(all).toEqual([1,GENERAL_ACTION_QUALIFICATION_CAP,20].sort((a,b)=>a-b));
  });
});
