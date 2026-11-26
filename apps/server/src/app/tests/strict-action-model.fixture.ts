import {parseActionModelCandidates} from '../Assistant/Actions/AssistantAction.candidate';
import {mechanicalActionWireExample} from '../Assistant/Actions/AssistantAction.mechanical-wire';
/** Synthetic provider fixture serialization, never a runtime fallback. Invalid
 * canonical fixtures stay invalid wire; they are not repaired into proposals. */
export function strictModelFixture(raw:any):unknown{
 if(parseActionModelCandidates(raw))return mechanicalActionWireExample(raw);
 if(raw&&raw.outcome==='clarify'&&Object.keys(raw).every(k=>['outcome','reason','reasonCode'].includes(k))){
  return {a:[],c:typeof raw.reason==='string'&&typeof raw.reasonCode==='string'?raw.reason+':'+raw.reasonCode:raw.reasonCode};
 }
 return {invalidCanonicalFixture:raw};
}
