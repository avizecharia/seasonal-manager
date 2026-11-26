import {malformedActionReply} from './AssistantAction.malformed-reply';
import {ProposalDiagnosticError} from '../Helpers/Assistant.proposal-diagnostics';
import {ProposalTransportError} from '../Helpers/GroqProposal.transport';
import {MECHANICAL_SCHEMA,MECHANICAL_PATHS,mechanicalActionWireExample,parseMechanicalActionModelCandidates} from './AssistantAction.mechanical-wire';
import {mechanicalActionModelRequest} from './AssistantAction.mechanical-wire';
import {promptTokenBound} from '../Helpers/GroqAssistant.engine';
const Ajv=require('ajv/dist/2020');
describe('malformed whole-request clarification, no repair or runtime wiring',()=>{
 it.each(['invalid_candidate_json','invalid_candidate','invalid_response'] as const)('genuine %s yields fixed non-saving clarification only',code=>{
 const out=malformedActionReply(new ProposalDiagnosticError(code))!;expect(out.status).toBe('clarification');expect(out.transport).toBe('external_live');expect(Object.keys(out).sort()).toEqual(['reply','status','transport']);expect(out.reply).toContain('הבקשה המלאה');expect(out.reply).toContain('לא נשמר שינוי עסקי');
 });
 it('transport subclass is recognized without exposing arbitrary exception text',()=>{const error=new ProposalTransportError('invalid_candidate');error.message='private model response';const out=malformedActionReply(error)!;expect(out.reply).not.toContain(error.message);});
 it.each(['interpretation_disabled','interpretation_timeout','provider_rate_limited','transport_failed','invalid_interpretation'] as const)('does not mislabel %s as malformed',code=>expect(malformedActionReply(new ProposalDiagnosticError(code))).toBeNull());
 it('does not trust object code or ordinary error message',()=>{expect(malformedActionReply({code:'invalid_candidate'})).toBeNull();expect(malformedActionReply(Error('invalid_candidate'))).toBeNull();});
 it('exact-failure-shaped synthetic placeholders remain rejected',()=>{
 const raw={a:[{k:'product.create',f:[{p:'name',v:'לולב',e:'לולב'},{p:'supplier',v:null,e:''},{p:'basePrice',v:null,e:''}]}],c:'ok'};const before=JSON.stringify(raw);expect(parseMechanicalActionModelCandidates(raw)).toBeNull();expect(new Ajv({strict:false}).compile(MECHANICAL_SCHEMA)(raw)).toBe(true);expect(malformedActionReply(new ProposalDiagnosticError('invalid_candidate'))).not.toBeNull();expect(JSON.stringify(raw)).toBe(before);
 });
 it('measures source-documented enum path constraint without changing frozen schema or claiming evidence length support',()=>{
 const proposed=JSON.parse(JSON.stringify(MECHANICAL_SCHEMA));proposed.properties.a.items.properties.f.items.properties.p.enum=MECHANICAL_PATHS;
 const valid=new Ajv({strict:false}).compile(proposed);for(const c of require('../../tests/local-composed-full18.fixture.json').cells)expect(valid(mechanicalActionWireExample(c.envelope))).toBe(true);
 expect(valid({a:[{k:'customer.create',f:[{p:'unknown_field',v:'x',e:'x'}]}],c:'ok'})).toBe(false);
 // Enum does NOT prevent the actual empty evidence or null placeholders.
 expect(valid({a:[{k:'product.create',f:[{p:'supplier',v:null,e:''}]}],c:'ok'})).toBe(true);
 const request=mechanicalActionModelRequest(require('../../tests/local-composed-full18.fixture.json').cells[0].message);const measure=(schema:any)=>promptTokenBound([...request.messages,{content:JSON.stringify({...request.response_format,json_schema:{...request.response_format.json_schema,schema}})}]);
 console.log('ISOLATED_ENUM_SCHEMA',{paths:MECHANICAL_PATHS.length,baseBound:measure(MECHANICAL_SCHEMA),proposedBound:measure(proposed),baseBytes:JSON.stringify(MECHANICAL_SCHEMA).length,proposedBytes:JSON.stringify(proposed).length});expect((MECHANICAL_SCHEMA as any).properties.a.items.properties.f.items.properties.p.enum).toBeUndefined();
 });
});
