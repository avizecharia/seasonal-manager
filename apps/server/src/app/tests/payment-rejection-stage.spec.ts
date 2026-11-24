import {resolveActionCandidates} from '../Assistant/Actions/AssistantAction.candidate';
import {ManagedActionChatBridge} from '../Assistant/Actions/AssistantAction.interpreter';
const cell=require('./finite-oracle-cells.fixture.json').find((x:any)=>x.id==='customer-check');
const good={outcome:'propose',candidates:[cell.candidate]};
describe('LOCAL static rejection diagnostics, no payload retention',()=>{
 it.each([
  ['invalid_envelope',null,cell.text],
  ['no_action_clause',good,''],
  ['candidate_clause_count',{outcome:'propose',candidates:[cell.candidate,cell.candidate]},cell.text],
  ['clause_binding',{outcome:'propose',candidates:[{kind:'payment.customer',fields:[]}]},cell.text],
 ] as const)('%s has identical safe result with absent/throwing hook',async(code,raw,text)=>{const seen:string[]=[];const resolver=jest.fn(async(c:any)=>[{kind:c.kind,input:{}}]);const baseline=await resolveActionCandidates(raw,text,resolver);expect(await resolveActionCandidates(raw,text,resolver,c=>seen.push(c))).toEqual(baseline);expect(seen).toEqual([code]);expect(await resolveActionCandidates(raw,text,resolver,()=>{throw Error('observer_failure');})).toEqual(baseline);expect(baseline.actions).toBeUndefined();});
 it('valid original reaches resolver unchanged and emits no rejection',async()=>{const seen:string[]=[];const actions:any=[{kind:'payment.customer',input:{}}];expect(await resolveActionCandidates(good,cell.text,async()=>actions,c=>seen.push(c))).toEqual({actions});expect(seen).toEqual([]);});
 it('separates resolver rejection from earlier evidence gates',async()=>{const seen:string[]=[];const resolver=jest.fn(async()=>null);expect(await resolveActionCandidates(good,cell.text,resolver,c=>seen.push(c))).toEqual({clarification:'ambiguous'});expect(resolver).toHaveBeenCalledTimes(1);expect(seen).toEqual(['resolver_rejected']);});
 it('bridge forwards static code only, throwing hook cannot alter clarification',async()=>{const seen:string[]=[];const bridge=new ManagedActionChatBridge({enabled:()=>true,interpret:async()=>good} as any,async()=>null,undefined,c=>{seen.push(c);throw Error('observer_failure');});const out=await bridge.interpret(cell.text,1,17,1);expect(out.status).toBe('clarification');expect(seen).toEqual(['resolver_rejected']);});
 it.each(['customer','amount','method','paidAt','dueDate'])('mutated %s evidence fails closed, hook cannot change result',async(path)=>{const raw=JSON.parse(JSON.stringify(good));raw.candidates[0].fields.find((f:any)=>f.path===path).evidence='SYNTHETIC_NOT_IN_MESSAGE';const seen:string[]=[];const resolve=jest.fn(async(c:any)=>[{kind:c.kind,input:{}}]);const baseline=await resolveActionCandidates(raw,cell.text,resolve);expect(baseline.actions).toBeUndefined();expect(await resolveActionCandidates(raw,cell.text,resolve,c=>seen.push(c))).toEqual(baseline);expect(seen).toHaveLength(1);expect(seen[0]).toMatch(/^(clause_binding|clause_evidence|field_evidence)$/);expect(await resolveActionCandidates(raw,cell.text,resolve,()=>{throw null;})).toEqual(baseline);});

});
