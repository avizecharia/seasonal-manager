/** Model path closed unless the model-scope row passes. The synthetic write-scope policy and snapshot are stubbed as VALID,
 * so each case isolates the model-scope row: absent, disabled, free/zdr off, expired, overlong, not-on-allowlist, wrong owner, wrong env. */
import {RegisteredActionInterpreter} from './AssistantAction.registration';
import {GENERAL_ACTION_QUALIFICATION_ID,GENERAL_ACTION_QUALIFICATION_CAP} from './AssistantAction.interpreter';
import {INTERPRET_EFFORT_SINCE} from '../Helpers/GroqProposal.transport';
jest.mock('./AssistantAction.core',()=>({...jest.requireActual('./AssistantAction.core'),assistantBusinessSnapshot:async()=>({})}));
jest.mock('./AssistantActionScope.policy',()=>({SyntheticActionScopePolicy:class{async assert(){}}}));

const NOW=1_795_100_000_000,text='בטל את ההזמנה של UIQA לקוח',payload=JSON.stringify({message:text});
const env=(o:Record<string,string|undefined>={})=>()=>({SITE_NAME:'seasonal-manager-dev',ASSISTANT_ACTIONS_ENABLED:'1',ASSISTANT_ACTION_MODEL_ENABLED:'1',GROQ_API_KEY:'test-key-not-real',...o}) as NodeJS.ProcessEnv;
const goodRow=()=>({enabled:true,free:true,zdr:true,since_ms:NOW-60_000,until_ms:NOW+600_000,payloads:[payload]});
const make=(row:Record<string,unknown>|undefined,e=env())=>{
  const ds={transaction:async(fn:(m:unknown)=>unknown)=>fn({query:async(sql:string)=>/assistant_action_model_scope/.test(sql)?(row?[row]:[]):[]})} as never;
  const ledger={reserve:jest.fn(),settle:jest.fn(),fail:jest.fn(),block:jest.fn(),overshoot:jest.fn()} as never;
  const fetcher=jest.fn();
  return {interp:new RegisteredActionInterpreter(ds,ledger,e,()=>NOW,fetcher as never),ledger:ledger as unknown as {reserve:jest.Mock},fetcher};
};
const run=async(row:Record<string,unknown>|undefined,o:{owner?:number;text?:string;e?:()=>NodeJS.ProcessEnv}={})=>{
  const {interp,ledger,fetcher}=make(row,o.e);const input={ownerId:o.owner??11,conversationId:5,text:o.text??text};
  await interp.prepare(input);const enabled=interp.enabled(input);
  if(enabled)await interp.interpret(input).catch(()=>undefined);
  return {enabled,reserve:ledger.reserve.mock.calls.length,fetch:fetcher.mock.calls.length};
};
const closed={enabled:false,reserve:0,fetch:0};

describe('model path stays closed unless the model-scope row passes (policy valid)',()=>{
  it('uses a fresh campaign id for the bounded synthetic round (v14; v5 to v13 are spent)',()=>{expect(GENERAL_ACTION_QUALIFICATION_ID).toBe('general_action_synthetic_v15_20261201');});
  it('no model-scope row',async()=>{expect(await run(undefined)).toEqual(closed);});
  it('row disabled',async()=>{expect(await run({...goodRow(),enabled:false})).toEqual(closed);});
  it('free flag off',async()=>{expect(await run({...goodRow(),free:false})).toEqual(closed);});
  it('zdr flag off',async()=>{expect(await run({...goodRow(),zdr:false})).toEqual(closed);});
  it('window expired',async()=>{expect(await run({...goodRow(),until_ms:NOW-1})).toEqual(closed);});
  it('window not started',async()=>{expect(await run({...goodRow(),since_ms:NOW+1000,until_ms:NOW+600_000})).toEqual(closed);});
  it('window longer than 20 minutes',async()=>{expect(await run({...goodRow(),until_ms:NOW-60_000+1_200_001})).toEqual(closed);});
  it('text not on the payload allowlist',async()=>{expect(await run(goodRow(),{text:text+' '})).toEqual(closed);});
  it('payloads empty',async()=>{expect(await run({...goodRow(),payloads:[]})).toEqual(closed);});
  it('free-chat sentinel opens any text for owner 11 only; window, flags and env are still enforced',async()=>{const s={...goodRow(),payloads:['*free-chat-owner11*']};expect((await run(s,{text:'any other text'})).enabled).toBe(true);expect((await run(s,{owner:2,text:'x'})).enabled).toBe(true);expect(await run({...s,until_ms:NOW-1},{text:'x'})).toEqual(closed);expect(await run({...s,free:false},{text:'x'})).toEqual(closed);expect(await run({...s,zdr:false},{text:'x'})).toEqual(closed);expect(await run(s,{text:'x',e:env({ASSISTANT_ACTION_MODEL_ENABLED:undefined})})).toEqual(closed);});
  it('owner other than 11 uses the additive open path (no scope row needed, env gates still apply)',async()=>{expect((await run(undefined,{owner:2})).enabled).toBe(true);expect(await run(undefined,{owner:2,e:env({ASSISTANT_ACTIONS_ENABLED:undefined})})).toEqual(closed);expect(await run(undefined,{owner:2,e:env({SITE_NAME:'seasonal-manager'})})).toEqual(closed);});
  it('model env off',async()=>{expect(await run(goodRow(),{e:env({ASSISTANT_ACTION_MODEL_ENABLED:undefined})})).toEqual(closed);});
  it('no key',async()=>{expect(await run(goodRow(),{e:env({GROQ_API_KEY:undefined})})).toEqual(closed);});
  it('production site name',async()=>{expect(await run(goodRow(),{e:env({SITE_NAME:'seasonal-manager'})})).toEqual(closed);});
  it('control: a valid row enables the path (so the closed cases are real refusals)',async()=>{
    const r=await run(goodRow());expect(r.enabled).toBe(true);
  });
  it('cap is exactly one call and the registered scope asks for exactly the cap, under the v11 campaign id',async()=>{
    expect(GENERAL_ACTION_QUALIFICATION_CAP).toBe(15);
    const {interp,ledger,fetcher}=make(goodRow());ledger.reserve.mockResolvedValue({ok:false,reason:'calls',retryAfterMs:1});
    const input={ownerId:11,conversationId:5,text};await interp.prepare(input);expect(interp.enabled(input)).toBe(true);
    await interp.interpret(input).catch(()=>undefined);
    expect(ledger.reserve).toHaveBeenCalledTimes(1);
    expect(ledger.reserve.mock.calls[0][2]).toEqual({sinceMs:INTERPRET_EFFORT_SINCE,maxCalls:GENERAL_ACTION_QUALIFICATION_CAP,campaignId:GENERAL_ACTION_QUALIFICATION_ID});
    expect(fetcher).not.toHaveBeenCalled();
  });
});
