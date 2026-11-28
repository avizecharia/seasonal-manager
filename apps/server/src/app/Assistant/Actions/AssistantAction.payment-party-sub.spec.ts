import { readFileSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { PAYMENT_PARTY_SUBS } from './AssistantAction.business-resolver';
import { sourceBindWhy } from './AssistantAction.payment-party-source';
import { season, product, box, realProducts, realPurchases, realPayments, spot, preOrder } from './AssistantAction.dummy-fixture';
import { BoxEntity, CustomerEntity, PaymentEntity, ProductEntity, PurchaseEntity, SaleEntity, SeasonEntity, SupplierEntity } from '../../entities/entities';

/** Value-free payment_party sub-reasons: closed enum, booleans and counts only. Offline, dummy data. */
const f = (path: string, value: string | number, evidence = String(value)) => ({ path, value, evidence });
const C = (id: number, name: string) => ({ id, name, userId: 11, archivedAt: null });
const ds = (customers: unknown[], suppliers: unknown[]) => {
  const data = new Map<unknown, unknown[]>([[SeasonEntity, [season]], [CustomerEntity, customers], [SupplierEntity, suppliers], [ProductEntity, realProducts], [BoxEntity, [box]], [SaleEntity, [spot, preOrder]], [PurchaseEntity, realPurchases], [PaymentEntity, realPayments]]);
  const m = { find: (async (entity: unknown) => data.get(entity) ?? []), findOne: (async () => null), query: (async () => []), createQueryBuilder: (() => undefined) };
  return { ...m, manager: m } as never;
};
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined); });
afterEach(() => warn.mockRestore());
const env = (v: string, e: string, kind = 'payment.customer') => ({ outcome: 'propose', candidates: [{ kind, fields: [f(kind === 'payment.customer' ? 'customer' : 'supplier', v, e), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', '2026-11-26')] }] });
async function subs(text: string, e: unknown, customers: unknown[], suppliers: unknown[] = []) {
  warn.mockClear();
  const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => e } as never;
  const r: any = await new AssistantActionRouter(ds(customers, suppliers), managed).interpret(text, 13, 11, 233);
  const logs = warn.mock.calls.map(c => c[0]).filter((x: any) => x?.event === 'assistant_business_rejection');
  expect(JSON.stringify(warn.mock.calls)).not.toMatch(/UIQA|Cohen|דנה|Fresh|ספק דמה/);
  return { status: r.status, logs };
}
const T = 'UIQA לקוח שילם 50 שקל במזומן בתאריך 2026-11-26';
describe('payment_party sub-reasons through the full router (static, value-free)', () => {
  it('bound: no rejection log', async () => { const r = await subs(T, env('UIQA', 'UIQA לקוח'), [C(17, 'UIQA לקוח')]); expect(r.status).toBe('recognized'); expect(r.logs).toEqual([]); });
  it('no owned name in the text', async () => expect((await subs('דנה שילם 50 שקל במזומן בתאריך 2026-11-26', env('דנה', 'דנה'), [C(17, 'UIQA לקוח')])).logs).toEqual([{ event: 'assistant_business_rejection', code: 'payment_party', sub: 'none_in_text' }]));
  it('twin owned records (same comparison name)', async () => expect((await subs(T, env('UIQA', 'UIQA לקוח'), [C(17, 'UIQA לקוח'), C(18, 'uiqa  לקוח')])).logs).toEqual([{ event: 'assistant_business_rejection', code: 'payment_party', sub: 'twin_records' }]));
  it('evidence that is not a sub-span of the matched name', async () => expect((await subs(T, env('UIQA', 'UIQA לקוח שילם'), [C(17, 'UIQA לקוח')])).logs).toEqual([{ event: 'assistant_business_rejection', code: 'payment_party', sub: 'evidence_not_subspan' }]));
  it('every logged sub is from the closed list and carries no free text', async () => {
    for (const sub of PAYMENT_PARTY_SUBS) expect(sub).toMatch(/^[a-z_]+$/);
    expect(new Set(PAYMENT_PARTY_SUBS).size).toBe(PAYMENT_PARTY_SUBS.length);
  });
});
describe('other payment_party exits keep a closed sub (full router)', () => {
  it.each([
    ['direction', 'רשום תשלום לדנה כהן 50 שקל במזומן בתאריך 2026-11-26', 'דנה כהן', 'דנה כהן', [C(1, 'דנה כהן')], 'direction_opposite'],
    ['glued', 'רשום תשלום בדנה כהן 50 שקל במזומן בתאריך 2026-11-26', 'דנה כהן', 'דנה כהן', [C(1, 'דנה כהן')], 'glued_letter'],
  ] as const)('%s', async (_n, t, v, e, cs, sub) => {
    const r = await subs(t, env(v, e), [...cs]);
    expect(r.status).toBe('clarification');
    expect(r.logs).toEqual([{ event: 'assistant_business_rejection', code: 'payment_party', sub }]);
  });
});
describe('helper sourceBindWhy is value-free', () => {
  it('returns only enum members or null', () => {
    const rows = [{ name: 'UIQA לקוח' }];
    expect(sourceBindWhy(T, rows, 'UIQA', 'UIQA לקוח')).toBeNull();
    expect(sourceBindWhy(T, rows, undefined, 'x')).toBe('value_missing');
    expect(sourceBindWhy('דנה', rows, 'a', 'b')).toBe('none_in_text');
    expect(sourceBindWhy('x UIQA לקוח y', [{ name: 'UIQA לקוח' }, { name: 'UIQA' }], 'UIQA', 'UIQA')).toBe('several_in_text');
    expect(sourceBindWhy('x UIQA לקוח y', rows, 'UIQA לקוחות', 'UIQA')).toBe('value_not_subspan');
    expect(sourceBindWhy('x UIQA לקוח y', rows, 'UIQA', 'UIQA לקוח y')).toBe('evidence_not_subspan');
  });
});
describe('source scan: every payment_party exit in the resolver carries a sub', () => {
  const src = readFileSync(join(__dirname, 'AssistantAction.business-resolver.ts'), 'utf8');
  it('no bare reject(payment_party) and every sub is in the closed list', () => {
    const calls = [...src.matchAll(/this\.reject\('payment_party'(,[^)]*)?\)/g)];
    expect(calls.length).toBeGreaterThanOrEqual(6);
    for (const c of calls) expect(c[1]).toBeTruthy();
    for (const m of src.matchAll(/reject\('payment_party', '([a-z_]+)'\)/g)) expect(PAYMENT_PARTY_SUBS as readonly string[]).toContain(m[1]);
    for (const m of src.matchAll(/why\.sub = '([a-z_]+)'/g)) expect(PAYMENT_PARTY_SUBS as readonly string[]).toContain(m[1]);
  });
});
