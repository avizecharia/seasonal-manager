import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { fakeDs } from './AssistantAction.dummy-fixture';

/**
 * Binding matrix for the positive payment payload, through the real router, bridge and business resolver. It pins CURRENT
 * behavior, and labels each row: INTENDED_OK (accepted), TRULY_UNSAFE (must stay refused), CONSERVATIVE_GAP (a natural phrasing that is
 * refused today; documented, not changed here). No provider, no database. Static reason codes only.
 */
const f = (path: string, value: string | number | boolean | null, evidence = String(value)) => ({ path, value, evidence });
const DD = '26.11.2026', ISO = '2026-11-26';
const T = (date: string) => `UIQA לקוח שילם 50 שקל במזומן בתאריך ${date}`;
const env = (o: { customer?: unknown[]; amount?: unknown[]; method?: unknown[]; paidAt: unknown[] }) => ({ outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [...(o.customer ?? [f('customer', 'UIQA לקוח')]), ...(o.method ?? [f('method', 'cash', 'במזומן')]), ...(o.amount ?? [f('amount', 50, '50 שקל')]), ...o.paidAt] }] });
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined); });
afterEach(() => warn.mockRestore());
const run = async (text: string, e: unknown) => {
  warn.mockClear();
  const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => e } as never;
  const r = await new AssistantActionRouter(fakeDs(), managed).interpret(text, 13, 11, 233);
  const codes = warn.mock.calls.map(c => c[0] as Record<string, unknown>).filter(x => x && typeof x === 'object' && String(x.event).includes('rejection')).map(x => x.code);
  expect(JSON.stringify(warn.mock.calls)).not.toContain('UIQA');
  return { status: r.status, codes };
};
const OK = { status: 'recognized', codes: [] as unknown[] };
const refused = (...codes: string[]) => ({ status: 'clarification', codes });

describe('payment binding matrix (current behavior, labelled)', () => {
  it('INTENDED_OK: value copied exactly from the text, DD.MM.YYYY or YYYY-MM-DD, bare or role word or quoted name', async () => {
    expect(await run(T(DD), env({ paidAt: [f('paidAt', DD)] }))).toEqual(OK);
    expect(await run(T(ISO), env({ paidAt: [f('paidAt', ISO)] }))).toEqual(OK);
    expect(await run('הלקוח UIQA לקוח שילם 50 שקל במזומן בתאריך ' + DD, env({ paidAt: [f('paidAt', DD)] }))).toEqual(OK);
    expect(await run('הלקוח "UIQA לקוח" שילם 50 שקל במזומן בתאריך ' + DD, env({ paidAt: [f('paidAt', DD)] }))).toEqual(OK);
    expect(await run(T(DD), env({ paidAt: [f('paidAt', DD, 'בתאריך ' + DD)] }))).toEqual(OK);
    expect(await run(T(DD), env({ amount: [f('amount', 50, '50')], method: [f('method', 'cash', 'מזומן')], paidAt: [f('paidAt', DD)] }))).toEqual(OK);
  });
  it('the bare text is NOT the cause: it passes with an exact envelope, and so does every quoted/role form of the same sentence', async () => {
    for (const text of [T(DD), 'הלקוח UIQA לקוח שילם 50 שקל במזומן בתאריך ' + DD, '"UIQA לקוח" שילם 50 שקל במזומן בתאריך ' + DD])
      expect((await run(text, env({ paidAt: [f('paidAt', DD)] }))).status).toBe('recognized');
  });
  it('CLAUSE_BINDING causes (the only rejection code seen hosted): a field VALUE that is not a literal substring of the text', async () => {
    // date normalized DD.MM.YYYY -> ISO, text keeps DD.MM.YYYY; and the reverse
    expect(await run(T(DD), env({ paidAt: [f('paidAt', ISO, DD)] }))).toEqual(refused('clause_binding'));
    expect(await run(T(ISO), env({ paidAt: [f('paidAt', DD, ISO)] }))).toEqual(refused('clause_binding'));
    // numeric date, role word glued into the customer value
    expect(await run(T(DD), env({ paidAt: [f('paidAt', 20261126, DD)] }))).toEqual(refused('clause_binding'));
    expect(await run(T(DD), env({ customer: [f('customer', 'לקוח UIQA לקוח')], paidAt: [f('paidAt', DD)] }))).toEqual(refused('clause_binding'));
  });
  it('OTHER rejection codes differ, so they are excluded as the hosted cause', async () => {
    // Changed by the payment source-binding stage: a model-shortened value ("UIQA", evidence "UIQA לקוח") with the full unique owned name in the text is now bound by the server (see payment-party-source.spec.ts).
    expect(await run(T(DD), env({ customer: [f('customer', 'UIQA')], paidAt: [f('paidAt', DD)] }))).toEqual(OK);
    expect(await run(T(DD), env({ method: [f('method', 'מזומן', 'במזומן')], paidAt: [f('paidAt', DD)] }))).toEqual(refused('payment_method', 'resolver_rejected'));
    expect(await run(T(DD), env({ customer: [f('customer', 'UIQA לקוח', '"UIQA לקוח"')], paidAt: [f('paidAt', DD)] }))).toEqual(refused('field_evidence'));
  });
  it('TRULY_UNSAFE: a normalized date that disagrees with the text must never be accepted (day/month swap, wrong day)', async () => {
    expect((await run('UIQA לקוח שילם 50 שקל במזומן בתאריך 01.02.2026', env({ paidAt: [f('paidAt', '2026-01-02', '01.02.2026')] }))).status).toBe('clarification');
    expect((await run(T(DD), env({ paidAt: [f('paidAt', '2026-11-27', DD)] }))).status).toBe('clarification');
  });
  it('CONSERVATIVE_GAP (documented, unchanged): "מהלקוח", "ש-" glue and a trailing-date phrasing are refused even with an exact envelope', async () => {
    expect(await run('רשום תשלום מהלקוח "UIQA לקוח" 50 שקל במזומן בתאריך ' + DD, env({ paidAt: [f('paidAt', DD)] }))).toEqual(refused('clause_binding'));
    expect(await run('רשום ש-UIQA לקוח שילם 50 שקל במזומן בתאריך ' + DD, env({ paidAt: [f('paidAt', DD)] }))).toEqual(refused('clause_binding'));
    expect(await run('רשום תשלום מלקוח UIQA לקוח 50 שקל במזומן בתאריך ' + DD, env({ paidAt: [f('paidAt', DD)] }))).toEqual(OK);
  });
});

describe('exact v14 ISO payload with the ideal ISO envelope (real router, resolver, dummy fixture)', () => {
  it('is recognized with one payment.customer action and logs no rejection', async () => {
    warn.mockClear();
    const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => env({ paidAt: [f('paidAt', ISO)] }) } as never;
    const r = await new AssistantActionRouter(fakeDs(), managed).interpret('UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26', 13, 11, 233);
    expect(r.status).toBe('recognized');
    const acts = ((r as unknown as { actions?: { kind: string }[] }).actions ?? []);
    expect(acts.map(a => a.kind)).toEqual(['payment.customer']);
    expect(warn.mock.calls.filter(c => JSON.stringify(c).includes('rejection'))).toEqual([]);
  });
});
