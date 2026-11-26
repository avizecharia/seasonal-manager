import { Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { resolveActionCandidates, ACTION_REJECTION_SUBS, isClosedActionPath, safeRejectionDetail } from './AssistantAction.candidate';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';

/** Static sub-reason for every false exit of the clause binder. Values, evidence and text never appear: only closed enums and closed field paths. */
const f = (p: string, value: string | number | boolean | null, evidence = String(value)) => ({ path: p, value, evidence });
const pay = (fields: unknown[]) => ({ outcome: 'propose', candidates: [{ kind: 'payment.customer', fields }] });
const D = '26.11.2026';
const good = (extra: Record<string, ReturnType<typeof f>> = {}): ReturnType<typeof f>[] => [f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', D), ...Object.values(extra)];
const T = `UIQA לקוח שילם 50 שקל במזומן בתאריך ${D}`;
async function run(raw: unknown, text: string, resolver: (c: { kind: string }) => Promise<unknown[] | null> = async c => [{ kind: c.kind }]) {
  const seen: [string, unknown][] = [];
  const out = await resolveActionCandidates(raw, text, resolver as never, (code, detail) => { seen.push([code, detail]); });
  return { out, seen };
}
const one = async (raw: unknown, text: string) => { const { seen } = await run(raw, text); expect(seen).toHaveLength(1); return seen[0]; };

describe('binder sub-reasons: every false exit has a closed code (and a closed field path where a field is the cause)', () => {
  it('accepted input reports nothing', async () => { const { out, seen } = await run(pay(good()), T); expect(out.actions).toHaveLength(1); expect(seen).toEqual([]); });
  it('target_literal ($target)', async () => expect(await one({ outcome: 'propose', candidates: [{ kind: 'order.cancel', target: { label: 'אחר', evidence: 'UIQA לקוח' }, fields: [] }] }, 'בטל את ההזמנה של "UIQA לקוח"')).toEqual(['clause_binding', { sub: 'target_literal', path: '$target' }]));
  it('string_literal with the field path (date normalized to ISO)', async () => expect(await one(pay(good().map(x => x.path === 'paidAt' ? f('paidAt', '2026-11-26', D) : x)), T)).toEqual(['clause_binding', { sub: 'string_literal', path: 'paidAt' }]));
  it('string_literal path for the customer value', async () => expect(await one(pay(good().map(x => x.path === 'customer' ? f('customer', 'לקוח UIQA לקוח', 'UIQA לקוח') : x)), T)).toEqual(['clause_binding', { sub: 'string_literal', path: 'customer' }]));
  it('numeric_whole with the amount path', async () => expect(await one(pay(good().map(x => x.path === 'amount' ? f('amount', 50, '50 שקל') : x)), T.replace('50 שקל', '150 שקל'))).toEqual(['clause_binding', { sub: 'numeric_whole', path: 'amount' }]));
  it('verb_count (two mutation verbs)', async () => expect(await one(pay(good()), 'UIQA לקוח שילם רשום 50 שקל במזומן בתאריך ' + D)).toEqual(['clause_binding', { sub: 'verb_count' }]));
  it('residual_token (a word the scaffold does not cover)', async () => expect(await one(pay(good()), 'UIQA לקוח שילם מראש 50 שקל במזומן בתאריך ' + D)).toEqual(['clause_binding', { sub: 'residual_token' }]));
  it('evidence_not_in_clause (evidence spread over two clauses)', async () => expect(await one(pay([f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', D)]), `שילם 50 שקל במזומן בתאריך ${D}; בטל את ההזמנה של "UIQA לקוח"`)).toEqual(['clause_binding', { sub: 'evidence_not_in_clause' }]));
  it('multiple_eligible (two identical clauses, one candidate)', async () => expect(await one(pay(good()), `${T}; ${T}`)).toEqual(['clause_binding', { sub: 'multiple_eligible' }]));
  it('clause_owned (second candidate only fits an already owned clause)', async () => {
    const raw = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: good() }, { kind: 'payment.customer', fields: good() }] };
    const { seen } = await run(raw, `${T}; UIQA לקוח שילם 70 שקל במזומן בתאריך ${D}`);
    expect(seen).toEqual([['clause_binding', { sub: 'clause_owned' }]]);
  });
  it('create_phrase_missing (create kind, no create phrase in any clause that holds the evidence)', async () => expect(await one({ outcome: 'propose', candidates: [{ kind: 'customer.create', fields: [f('name', 'דנה')] }] }, 'דנה לקוח חדש; דנה')).toEqual(['clause_binding', { sub: 'create_phrase_missing' }]));
  it('field_evidence with the field path (enum evidence not in the text)', async () => expect(await one(pay(good().map(x => x.path === 'method' ? f('method', 'cash', 'כסף מזומן') : x)), T)).toEqual(['field_evidence', { sub: 'evidence_not_in_clause', path: 'method' }]));
  it('string_evidence with the field path (value not inside its own evidence)', async () => expect(await one(pay(good().map(x => x.path === 'customer' ? f('customer', 'UIQA לקוח', 'שילם') : x)), T)).toEqual(['string_evidence', { sub: 'string_literal', path: 'customer' }]));
  it('resolver_rejected: null result, and kind mismatch', async () => {
    expect((await run(pay(good()), T, async () => null)).seen).toEqual([['resolver_rejected', { sub: 'resolver_null' }]]);
    expect((await run(pay(good()), T, async () => [{ kind: 'customer.create' }])).seen).toEqual([['resolver_rejected', { sub: 'kind_mismatch' }]]);
  });
  it('codes that need no refinement stay single-purpose', async () => {
    expect((await run('x', T)).seen).toEqual([['invalid_envelope', undefined]]);
    expect((await run({ outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: good() }, { kind: 'payment.customer', fields: good() }] }, T)).seen[0][0]).toBe('candidate_clause_count');
  });
  it('closed sets: every sub and every path the guard accepts is a member; anything else is dropped', () => {
    for (const sub of ACTION_REJECTION_SUBS) expect(safeRejectionDetail({ sub })).toEqual({ sub });
    expect(safeRejectionDetail({ sub: 'UIQA לקוח' })).toBeUndefined();
    expect(safeRejectionDetail({ sub: 'verb_count', path: 'UIQA לקוח' })).toEqual({ sub: 'verb_count' });
    expect(safeRejectionDetail({ sub: 'string_literal', path: 'lines.3.product' })).toEqual({ sub: 'string_literal', path: 'lines.3.product' });
    expect(isClosedActionPath('lines.99.product')).toBe(false);
  });
  it('prevention (source scan): every refining exit of the binder passes a detail argument', () => {
    const src = fs.readFileSync(path.join(__dirname, 'AssistantAction.candidate.ts'), 'utf8');
    const calls = [...src.matchAll(/reject\('(\w+)','(\w+)'(,[^)]*)?\)/g)];
    const refining = new Set(['clause_binding', 'clause_evidence', 'clause_alignment', 'resolver_rejected', 'target_evidence', 'field_evidence', 'numeric_evidence', 'string_evidence']);
    expect(calls.length).toBeGreaterThan(10);
    for (const [call, , code, detail] of calls) if (refining.has(code)) expect([call, !!detail]).toEqual([call, true]);
  });
});

describe('composed: the sub-reason reaches the log line through the real router, with no value in it', () => {
  it('ISO date: assistant_resolution_rejection {code, sub, path}, nothing else', async () => {
    const warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => pay(good().map(x => x.path === 'paidAt' ? f('paidAt', '2026-11-26', D) : x)) } as never;
    const r = await new AssistantActionRouter(fakeDs(), managed).interpret(T, 13, 11, 233);
    const lines = warn.mock.calls.map(c => c[0] as Record<string, unknown>).filter(x => x && typeof x === 'object');
    warn.mockRestore();
    expect(r.status).toBe('clarification');
    expect(lines).toEqual([{ event: 'assistant_resolution_rejection', code: 'clause_binding', sub: 'string_literal', path: 'paidAt' }]);
    expect(JSON.stringify(lines)).not.toMatch(/UIQA|2026|50/);
  });
});
