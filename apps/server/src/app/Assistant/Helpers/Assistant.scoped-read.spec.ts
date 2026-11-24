import {RegisteredScopedReadEngine} from './Assistant.scoped-read';
import {assistantBusinessSnapshot} from '../Actions/AssistantAction.core';
import {DataSource} from 'typeorm';
jest.mock('../Actions/AssistantAction.core',()=>({assistantBusinessSnapshot:jest.fn()}));
const snapshot=assistantBusinessSnapshot as jest.Mock;
function setup(){
 const env:NodeJS.ProcessEnv={SITE_NAME:'seasonal-manager-dev',ASSISTANT_SCOPED_READ_ENABLED:'1',ASSISTANT_ENGINE_ENABLED:'0',ASSISTANT_ACTIONS_ENABLED:'1',AUTH_SECRET:'local-only-scoped-read-test-secret-123456'};
 const write:any={enabled:true,free:true,snapshot_hash:'a'.repeat(64),since_ms:1000,until_ms:100000,commit_count:1,max_commits:1,conversations:[9]};
 const read:any={enabled:true,since_ms:1000,until_ms:100000,season_ids:[1,2]};let owned=[{id:1},{id:2}],conversation:any={kind:'assistant',createdAt:2000};
 const manager:any={query:jest.fn(async(sql:string)=>sql.includes('assistant_action_synthetic_scope')?[write]:sql.includes('assistant_scoped_read_scope')?[read]:sql.includes('FROM season')?owned:sql.includes('FROM assistant_conversation')?conversation?[conversation]:[]:[])};
 const ds={transaction:async(fn:any)=>fn(manager)} as DataSource;
 const legacy={isEnabled:jest.fn(()=>false),reply:jest.fn(async()=>({text:'legacy',providerText:'legacy'}))};
 const localReply=jest.fn(async()=>({text:'safe local result',providerText:'marker'}));const local=jest.fn((_e:any)=>({isEnabled:()=>true,reply:localReply}));
 const engine=new RegisteredScopedReadEngine(ds,legacy,local,()=>env,()=>5000);snapshot.mockReset().mockResolvedValue('a'.repeat(64));
 return{engine,env,write,read,manager,legacy,local,localReply,setOwned:(v:any)=>owned=v,setConversation:(v:any)=>conversation=v};
}
const ctx={userId:11,conversationId:9,conversationCreatedAt:2000,currentSeasonId:1};
describe('registered scoped local reads, provider-free integration gate',()=>{
 it('requires registered matching fixture and constructs only exact scoped configuration',async()=>{const h=setup();expect(await h.engine.available(ctx)).toBe(true);expect(await h.engine.reply([{role:'user',content:'תן סיכום'}],ctx)).toMatchObject({text:'safe local result'});const e=h.local.mock.calls[0][0];expect(e).toMatchObject({ASSISTANT_ENGINE_ENABLED:'1',ASSISTANT_QA_USER_ID:'11',ASSISTANT_QA_SEASON_IDS:'1,2',ASSISTANT_QA_SINCE:'1000',ASSISTANT_QA_UNTIL:'100000',GROQ_API_KEY:'scoped-local-no-provider'});expect(h.legacy.reply).not.toHaveBeenCalled();});
 it.each(['SITE_NAME','ASSISTANT_SCOPED_READ_ENABLED','ASSISTANT_ACTIONS_ENABLED','AUTH_SECRET'])('missing %s never enables the local scope',async key=>{const h=setup();delete h.env[key];expect(await h.engine.available(ctx)).toBe(false);expect(h.local).not.toHaveBeenCalled();});
 it('does not allow the legacy broad engine gate at the same time',async()=>{const h=setup();h.env.ASSISTANT_ENGINE_ENABLED='1';expect(await h.engine.available(ctx)).toBe(false);await expect(h.engine.reply([],ctx)).rejects.toThrow();expect(h.localReply).not.toHaveBeenCalled();});
 it('denies other owner, nonowned current season and missing conversation',async()=>{const h=setup();for(const c of [{...ctx,userId:12},{...ctx,currentSeasonId:3}])expect(await h.engine.available(c)).toBe(false);await expect(h.engine.reply([],{...ctx,conversationId:undefined})).rejects.toThrow();h.setConversation(null);expect(await h.engine.available(ctx)).toBe(false);});
 it('denies revoked read or write scope, expiry and changed snapshot',async()=>{const h=setup();h.read.enabled=false;expect(await h.engine.available(ctx)).toBe(false);h.read.enabled=true;h.write.enabled=false;expect(await h.engine.available(ctx)).toBe(false);h.write.enabled=true;h.read.until_ms=5000;expect(await h.engine.available(ctx)).toBe(false);h.read.until_ms=100000;snapshot.mockResolvedValue('b'.repeat(64));expect(await h.engine.available(ctx)).toBe(false);});
 it('requires two distinct actually owned seasons',async()=>{const h=setup();h.setOwned([{id:1}]);expect(await h.engine.available(ctx)).toBe(false);h.setOwned([{id:1},{id:2}]);h.read.season_ids=[1,1];expect(await h.engine.available(ctx)).toBe(false);});
 it('does not disclose an answer when gate is revoked while rendering',async()=>{const h=setup();h.localReply.mockImplementation(async()=>{h.env.ASSISTANT_SCOPED_READ_ENABLED='0';return{text:'must not escape',providerText:'marker'};});await expect(h.engine.reply([],ctx)).rejects.toThrow();});
 it('does not disclose an answer when snapshot changes while rendering',async()=>{const h=setup();snapshot.mockResolvedValueOnce('a'.repeat(64)).mockResolvedValueOnce('b'.repeat(64));await expect(h.engine.reply([],ctx)).rejects.toThrow();});
 it('preserves existing disabled/legacy behavior when local flag is absent',async()=>{const h=setup();delete h.env.ASSISTANT_SCOPED_READ_ENABLED;await h.engine.reply([],ctx);expect(h.legacy.reply).toHaveBeenCalled();expect(h.local).not.toHaveBeenCalled();});
});
