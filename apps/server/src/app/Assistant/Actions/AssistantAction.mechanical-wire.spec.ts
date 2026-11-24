import {ACTION_INPUT_REQUIREMENTS} from './AssistantAction.requirements';
import {ACTION_WIRE_KIND_CODES,resolveActionCandidates} from './AssistantAction.candidate';
import {MECHANICAL_KINDS,MECHANICAL_PATHS,MECHANICAL_SCHEMA,MECHANICAL_SYSTEM,mechanicalActionWireExample,parseMechanicalActionModelCandidates,mechanicalActionWireDiagnostic,mechanicalActionModelRequest} from './AssistantAction.mechanical-wire';
import {promptTokenBound} from '../Helpers/GroqAssistant.engine';
const fixtures=require('../../tests/lossless-typed-wire.fixture.json');
const clone=(x:any)=>JSON.parse(JSON.stringify(x));
const Ajv=require('ajv/dist/2020'),grammar=new Ajv({strict:false}).compile(MECHANICAL_SCHEMA);
describe('mechanical candidate proof, not runtime enabled',()=>{
 it('derives exact26kind/17target/9free and finite indexed paths without legacy aliases',()=>{
  expect([...MECHANICAL_KINDS].sort()).toEqual(Object.values(ACTION_WIRE_KIND_CODES).sort());expect(MECHANICAL_KINDS.filter(k=>ACTION_INPUT_REQUIREMENTS[k].target)).toHaveLength(17);expect(new Set(MECHANICAL_PATHS).size).toBe(MECHANICAL_PATHS.length);expect(MECHANICAL_PATHS).not.toContain('target');expect(MECHANICAL_PATHS).not.toContain('all');expect(MECHANICAL_PATHS).not.toContain('lines.product');expect(MECHANICAL_PATHS).not.toContain('lines.20.product');
 });
 it.each(MECHANICAL_KINDS)('canonical representation roundtrip %s',kind=>{
  const candidate=fixtures.cells.flatMap((c:any)=>c.envelope.candidates??[]).find((c:any)=>c.kind===kind),canonical={outcome:'propose',candidates:[candidate]};const raw=mechanicalActionWireExample(canonical as any);expect(grammar(raw)).toBe(true);expect(parseMechanicalActionModelCandidates(raw)).toEqual(canonical);
 });
 it.each(fixtures.cells.map((c:any)=>[c.id,c]))('unchanged frozen canonical envelope %s',(_id,c:any)=>{expect(parseMechanicalActionModelCandidates(mechanicalActionWireExample(c.envelope))).toEqual(c.envelope);});
 it.each(['t','target','all','secret_user_text'])('rejects aliases/unknown data without diagnostic disclosure %s',key=>{
  const raw:any=mechanicalActionWireExample(fixtures.cells[0].envelope);raw.a[0][key]='PRIVATE_SENTINEL';expect(parseMechanicalActionModelCandidates(raw)).toBeNull();expect(JSON.stringify(mechanicalActionWireDiagnostic(raw))).not.toContain('PRIVATE_SENTINEL');if(key==='secret_user_text')expect(JSON.stringify(mechanicalActionWireDiagnostic(raw))).not.toContain(key);
 });
 it('rejects draft reference on order before constructing valid prefix and does not repair absent status',async()=>{
  const raw:any=mechanicalActionWireExample(fixtures.cells[1].envelope);raw.a[1].f=raw.a[1].f.filter((f:any)=>f.p!=='status');raw.a[1].f.push({p:'$target',v:'draft',e:'טיוטה'});expect(parseMechanicalActionModelCandidates(raw)).toBeNull();expect(mechanicalActionWireDiagnostic(raw)?.issues[0].code).toBe('unexpected_target');raw.a[1].f.pop();const canonical=parseMechanicalActionModelCandidates(raw);expect(canonical).not.toBeNull();const resolver=jest.fn().mockResolvedValue(null);const out=await resolveActionCandidates(canonical,fixtures.cells[1].message,resolver);expect(out.actions).toBeUndefined();
 });
 it('quantifies current schema budget without widening guard',()=>{const r=mechanicalActionModelRequest('א'.repeat(800));expect(promptTokenBound([...r.messages,{content:JSON.stringify(r.response_format)}])).toBe(4970);expect(Buffer.byteLength(MECHANICAL_SYSTEM)).toBe(2122);expect(Buffer.byteLength(JSON.stringify(MECHANICAL_SCHEMA))).toBe(1117);});
});
