import { Logger } from '@nestjs/common';
import { RegisteredActionInterpreter } from './AssistantAction.registration';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';
import { MECHANICAL_FORMAT } from './AssistantAction.mechanical-wire';

jest.mock('./AssistantAction.core', () => ({ ...jest.requireActual('./AssistantAction.core'), assistantBusinessSnapshot: async () => ({}) }));
jest.mock('./AssistantActionScope.policy', () => ({ SyntheticActionScopePolicy: class { async assert() {} } }));

/**
 * COMPOSED failure-path matrix. Built exactly like app.module builds it: RegisteredActionInterpreter (no optional diagnostic hooks)
 * inside AssistantActionRouter with the real bridge and business resolver. Only the network (fetch), the ledger and the DB rows are fakes.
 * It is also the committed EXIT TABLE: every way a model call can end, the reply, the ledger finalize call and the one static log line.
 */
const NOW = 1_795_100_000_000;
const SECRET = 'PRIVATE_SENTINEL_VALUE';
const env = () => ({ SITE_NAME: 'seasonal-manager-dev', ASSISTANT_ACTIONS_ENABLED: '1', ASSISTANT_ACTION_MODEL_ENABLED: '1', GROQ_API_KEY: 'test-key-not-real' }) as NodeJS.ProcessEnv;
const USAGE = { prompt_tokens: 3400, completion_tokens: 300, total_tokens: 3700 };
const f = (p: string, v: string | number | boolean | null, e: string) => ({ p, v, e });
const wire = (a: unknown[], c = 'ok') => JSON.stringify({ a, c });
const cancelOk = wire([{ k: 'order.cancel', f: [f('$target', 'UIQA לקוח', '"UIQA לקוח"')] }]);
const stream = (text: string, status = 200, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(Buffer.from(text)); c.close(); } }) });
const completion = (content: unknown, o: { finish?: string; usage?: unknown; tool?: boolean; extraChoice?: boolean } = {}) => {
  const choice = { finish_reason: o.finish ?? 'stop', message: { content, ...(o.tool ? { tool_calls: [{ id: 'x' }] } : {}) } };
  return stream(JSON.stringify({ choices: o.extraChoice ? [choice, choice] : [choice], usage: 'usage' in o ? o.usage : USAGE }));
};
const TEXT = 'בטל את ההזמנה של הלקוח "UIQA לקוח"';
async function run(fetchImpl: () => unknown, text = TEXT) {
  const ledger = { reserve: jest.fn().mockResolvedValue({ ok: true, id: 1 }), settle: jest.fn(), fail: jest.fn(), block: jest.fn(), overshoot: jest.fn() };
  const row = { enabled: true, free: true, zdr: true, since_ms: NOW - 60_000, until_ms: NOW + 600_000, payloads: [JSON.stringify({ message: text })] };
  const mds = { transaction: async (fn: (m: unknown) => unknown) => fn({ query: async (sql: string) => (/assistant_action_model_scope/.test(sql) ? [row] : []) }) } as never;
  const fetcher = jest.fn(async () => fetchImpl());
  const managed = new RegisteredActionInterpreter(mds, ledger as never, env, () => NOW, fetcher as never);
  const router = new AssistantActionRouter(fakeDs(), managed);
  const out = await router.interpret(text, 13, 11, 233);
  return { out, ledger, fetcher, managed };
}
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined); });
afterEach(() => warn.mockRestore());
const events = () => warn.mock.calls.map(c => c[0] as Record<string, any>).filter(e => e && typeof e === 'object');
const named = (n: string) => events().filter(e => e.event === n);
const MALFORMED = 'לא עברה את הבדיקה', INCOMPLETE = 'פענוח המודל לא הושלם';

type Case = { name: string; res: () => unknown; code: string; reply: string; shape?: Record<string, unknown>; invalid?: { stage: string; code: string }; usage?: boolean };
const failures: Case[] = [
  { name: 'HTTP 200 body is not JSON', res: () => stream('<html>oops</html>'), code: 'invalid_response', reply: MALFORMED, shape: { bodyJson: false, finish: 'absent' } },
  { name: 'HTTP 200 JSON without choices', res: () => stream('{"id":"x"}'), code: 'invalid_response', reply: MALFORMED, shape: { bodyJson: true, choices: null } },
  { name: 'HTTP 200 two choices', res: () => completion(cancelOk, { extraChoice: true }), code: 'invalid_response', reply: MALFORMED, shape: { choices: 2 } },
  { name: 'content is null (nothing usable returned)', res: () => completion(null), code: 'invalid_response', reply: MALFORMED, shape: { contentIsString: false, contentChars: null } },
  { name: 'content is an empty string', res: () => completion(''), code: 'invalid_candidate_json', reply: MALFORMED, shape: { contentChars: 0, contentParses: false }, usage: true },
  { name: 'content is prose, not JSON', res: () => completion(SECRET + ' not json'), code: 'invalid_candidate_json', reply: MALFORMED, shape: { contentParses: false, contentEndsWithBrace: false }, usage: true },
  { name: 'content is truncated JSON with finish stop', res: () => completion('{"a":[{"k":"order.cancel","f":[{"p":"$target","v":"' + SECRET), code: 'invalid_candidate_json', reply: MALFORMED, shape: { contentParses: false, contentEndsWithBrace: false, finish: 'stop' }, usage: true },
  { name: 'content is a JSON array', res: () => completion('[]'), code: 'invalid_candidate', reply: MALFORMED, shape: { contentParses: true }, invalid: { stage: 'wire_normalization', code: 'object.base' }, usage: true },
  { name: 'content has an unknown top-level key', res: () => completion(JSON.stringify({ x: SECRET })), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'wire_normalization', code: 'object.unknown' }, usage: true },
  { name: 'unknown action kind', res: () => completion(wire([{ k: 'nope.kind', f: [] }])), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'wire_normalization', code: 'any.only' }, usage: true },
  { name: 'unknown path', res: () => completion(wire([{ k: 'order.cancel', f: [f('$target', 'x1', 'x1'), f('bogus', SECRET, SECRET)] }])), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'wire_normalization', code: 'any.only' }, usage: true },
  { name: 'order.cancel without the $target fact (ordinary "customer" fact instead)', res: () => completion(wire([{ k: 'order.cancel', f: [f('customer', 'UIQA לקוח', 'UIQA לקוח')] }])), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'semantic_shape', code: 'missing_target' }, usage: true },
  { name: 'order.cancel with $target AND an extra ordinary fact', res: () => completion(wire([{ k: 'order.cancel', f: [f('$target', 'UIQA לקוח', 'UIQA לקוח'), f('customer', 'UIQA לקוח', 'UIQA לקוח')] }])), code: 'invalid_candidate', reply: MALFORMED, usage: true },
  { name: 'empty evidence string', res: () => completion(wire([{ k: 'order.cancel', f: [f('$target', 'UIQA לקוח', '')] }])), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'wire_normalization', code: 'string.empty' }, usage: true },
  { name: 'empty value string', res: () => completion(wire([{ k: 'order.cancel', f: [f('$target', '', 'x')] }])), code: 'invalid_candidate', reply: MALFORMED, usage: true },
  { name: 'actions with a clarify token (mixed)', res: () => completion(wire([{ k: 'order.cancel', f: [f('$target', 'UIQA לקוח', 'UIQA לקוח')] }], 'missing_required')), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'semantic_shape', code: 'mixed_propose_clarify' }, usage: true },
  { name: 'ok with no actions', res: () => completion(wire([], 'ok')), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'semantic_shape', code: 'empty_proposal' }, usage: true },
  { name: 'unknown clarify token (a bare "missing" is NOT a valid token)', res: () => completion(wire([], 'missing')), code: 'invalid_candidate', reply: MALFORMED, invalid: { stage: 'wire_normalization', code: 'any.only' }, usage: true },
  { name: 'finish_reason length (cut at the completion cap)', res: () => completion(cancelOk, { finish: 'length' }), code: 'response_incomplete', reply: INCOMPLETE, shape: { finish: 'length' } },
  { name: 'finish_reason content_filter', res: () => completion(cancelOk, { finish: 'content_filter' }), code: 'response_incomplete', reply: INCOMPLETE, shape: { finish: 'content_filter' } },
  { name: 'tool_calls in the answer', res: () => completion(cancelOk, { tool: true }), code: 'response_tool_calls', reply: INCOMPLETE },
  { name: 'HTTP 400 json_validate_failed from the provider', res: () => stream(JSON.stringify({ error: { code: 'json_validate_failed', type: 'invalid_request_error', message: SECRET, failed_generation: '{"a":[' + SECRET } }), 400), code: 'provider_failed', reply: INCOMPLETE },
  { name: 'HTTP 401', res: () => stream('{}', 401), code: 'provider_auth_failed', reply: INCOMPLETE },
  { name: 'HTTP 500', res: () => stream('boom', 500), code: 'provider_failed', reply: INCOMPLETE },
  { name: 'fetch rejects (network)', res: () => { throw new Error(SECRET); }, code: 'transport_failed', reply: INCOMPLETE },
];

describe('composed failure matrix (RegisteredActionInterpreter inside the router, no optional hooks)', () => {
  it.each(failures)('$name', async c => {
    const { out, ledger, fetcher } = await run(c.res as () => unknown);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(out.status).toBe('clarification');
    expect(out.reply).toContain(c.reply);
    // Ledger: the full reservation stays counted (fail), never settled to a smaller number.
    expect(ledger.fail).toHaveBeenCalledWith(1); expect(ledger.settle).not.toHaveBeenCalled();
    // Exactly one failure line, with the code of the exit that ended the call.
    const failed = named('assistant_interpretation_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0].code).toBe(c.code);
    if (c.shape) expect(failed[0].responseShape).toMatchObject(c.shape);
    if (c.usage) expect(failed[0]).toMatchObject({ promptTokens: 3400, completionTokens: 300, totalTokens: 3700 });
    else expect(failed[0].totalTokens).toBeUndefined();
    const invalid = named('assistant_model_invalid');
    if (c.invalid) { expect(invalid).toHaveLength(1); expect(invalid[0].stage).toBe(c.invalid.stage); expect(invalid[0].issues.map((i: any) => i.code)).toContain(c.invalid.code); }
    else if (c.code !== 'invalid_candidate') expect(invalid).toHaveLength(0);
    // No raw model content, provider message or failed_generation text in any log line, any field.
    expect(JSON.stringify(events())).not.toContain(SECRET);
    expect(JSON.stringify(events())).not.toContain('UIQA');
    // Static-only keys on the failure line.
    expect(Object.keys(failed[0]).every(k => ['event', 'code', 'httpStatus', 'promptTokens', 'completionTokens', 'totalTokens', 'responseShape'].includes(k))).toBe(true);
  });
  it('HTTP 400 keeps the existing provider diagnostic line AND the general failure line with httpStatus', async () => {
    const { ledger } = await run(() => stream(JSON.stringify({ error: { code: 'json_validate_failed', type: 'invalid_request_error', failed_generation: '{"a":[' } }), 400));
    expect(named('assistant_provider_error')).toHaveLength(1);
    expect(named('assistant_provider_error')[0]).toMatchObject({ httpStatus: 400, providerCode: 'json_validate_failed', failedGeneration: { parsesAsJson: false, endsWithBrace: false } });
    expect(named('assistant_interpretation_failed')[0]).toMatchObject({ code: 'provider_failed', httpStatus: 400 });
    expect(ledger.fail).toHaveBeenCalled();
  });
  it('HTTP 429 blocks the ledger row with a bounded wait and logs the same failure line', async () => {
    const { ledger, out } = await run(() => stream('{}', 429, { 'retry-after': '7' }));
    expect(ledger.block).toHaveBeenCalledWith(1, NOW + 7000); expect(ledger.fail).not.toHaveBeenCalled();
    expect(out.reply).toContain(INCOMPLETE);
    expect(named('assistant_interpretation_failed')[0]).toMatchObject({ code: 'provider_rate_limited', httpStatus: 429 });
  });
  it('the three codes that produce the "model answer did not pass the check" reply are all covered by a row above', () => {
    const covered = new Set(failures.filter(c => c.reply === MALFORMED).map(c => c.code));
    expect([...covered].sort()).toEqual(['invalid_candidate', 'invalid_candidate_json', 'invalid_response']);
  });
  it('prevention: production wiring has NO optional hooks, and logging does not depend on them', async () => {
    const { managed, out } = await run(() => completion('[]'));
    expect((managed as any).invalidDiagnostic).toBeUndefined();
    expect((managed as any).clarificationDiagnostic).toBeUndefined();
    expect(out.reply).toContain(MALFORMED);
    expect(named('assistant_model_invalid')).toHaveLength(1);
    expect(named('assistant_interpretation_failed')).toHaveLength(1);
  });
  it('the request really is the strict json_schema request of the reviewed campaign', async () => {
    const { fetcher } = await run(() => completion(cancelOk));
    const body = JSON.parse(((fetcher.mock.calls[0] as unknown as [string, { body: string }])[1]).body);
    expect(body.response_format).toEqual(MECHANICAL_FORMAT);
    expect(body.max_completion_tokens).toBe(700);
  });
});

describe('composed success and refusal exits', () => {
  it('valid order.cancel answer, real dummy data (132 picked up): resolver refusal, usage settled, model_result + rejection lines', async () => {
    const { out, ledger } = await run(() => completion(cancelOk));
    expect(out.status).toBe('clarification');
    expect(ledger.settle).toHaveBeenCalledWith(1, 3700); expect(ledger.fail).not.toHaveBeenCalled();
    expect(named('assistant_model_result')).toEqual([expect.objectContaining({ outcome: 'propose', kinds: ['order.cancel'], promptTokens: 3400, completionTokens: 300, totalTokens: 3700 })]);
    expect(named('assistant_resolution_rejection')).toEqual([{ event: 'assistant_resolution_rejection', code: 'resolver_rejected', sub: 'resolver_null' }]);
    expect(named('assistant_interpretation_failed')).toHaveLength(0);
  });
  it('model clarification answer: settled, logged as clarify, no failure line', async () => {
    const { out, ledger } = await run(() => completion(wire([], 'missing_required')));
    expect(out.status).toBe('clarification');
    expect(ledger.settle).toHaveBeenCalledWith(1, 3700);
    expect(named('assistant_model_result')[0]).toMatchObject({ outcome: 'clarify' });
    expect(named('assistant_interpretation_failed')).toHaveLength(0);
  });
  it('valid payment answer with a date: recognized preview, settled', async () => {
    const t = 'UIQA לקוח שילם 50 שקל במזומן בתאריך 26.11.2026';
    const ans = wire([{ k: 'payment.customer', f: [f('customer', 'UIQA לקוח', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', '26.11.2026', '26.11.2026')] }]);
    const { out, ledger } = await run(() => completion(ans), t);
    expect(out.status).toBe('recognized');
    expect(ledger.settle).toHaveBeenCalledWith(1, 3700);
    expect(named('assistant_model_result')[0]).toMatchObject({ outcome: 'propose', kinds: ['payment.customer'] });
    expect(named('assistant_interpretation_failed')).toHaveLength(0);
  });
  it('overshoot beyond the reservation: atomic charge and stop, logged as a failure with the usage', async () => {
    const { ledger } = await run(() => completion(cancelOk, { usage: { prompt_tokens: 5000, completion_tokens: 500, total_tokens: 5500 } }));
    expect(ledger.overshoot).toHaveBeenCalled(); expect(ledger.fail).not.toHaveBeenCalled();
    expect(named('assistant_interpretation_failed')[0]).toMatchObject({ code: 'provider_usage_overshoot', totalTokens: 5500 });
  });
});
