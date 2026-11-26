import {mechanicalActionModelRequest} from '../Assistant/Actions/AssistantAction.mechanical-wire';
import {FINAL18_ROSTER,FINAL18_ROSTER_SHA256,payloadSha256} from '../Assistant/Helpers/Assistant.final18-v11-qa';
import {promptTokenBound} from '../Assistant/Helpers/GroqAssistant.engine';
import {createHash} from 'crypto';
it('every one of the 18 roster cells is funded exactly by the CURRENT request bound + 700, and the roster hash matches',()=>{
 const fx=require('./local-composed-full18.fixture.json');expect(FINAL18_ROSTER).toHaveLength(18);
 expect(createHash('sha256').update(JSON.stringify(FINAL18_ROSTER)).digest('hex')).toBe(FINAL18_ROSTER_SHA256);
 for(const e of FINAL18_ROSTER){const cell=fx.cells.find((c:any)=>payloadSha256(c.message)===e.payloadSha256);expect(cell).toBeDefined();
  const b=mechanicalActionModelRequest(cell.message);const need=promptTokenBound([...b.messages,{role:'system' as const,content:JSON.stringify(b.response_format)}])+700;expect({cell:e.cell,tokens:e.tokens}).toEqual({cell:e.cell,tokens:need});expect(need-700).toBeLessThanOrEqual(5000);}
});
