import { readFileSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { AssistantActionRouter } from './AssistantAction.router';
import { unwrapQuotes } from './AssistantAction.business-resolver';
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

const CU = [C(17, 'UIQA לקוח'), C(24, 'UIQA דנה Cohen')];
const SU = [{ id: 10, name: 'UIQA ספק', userId: 11, archivedAt: null }, { id: 18, name: 'UIQA ספק Fresh Farm', userId: 11, archivedAt: null }];
const TAIL = ' שילם 50 שקל במזומן בתאריך 2026-11-26';
const run = async (text: string, v: string, e: string, kind = 'payment.customer') => { const r = await subs(text, env(v, e, kind), CU, SU); return { status: r.status, logs: r.logs.map((l: any) => l.sub) }; };
describe('quote-wrapped party evidence (value must equal the name inside one matching quote pair)', () => {
  it('customer: straight quotes, exact owned name', async () => expect(await run('"UIQA לקוח"' + TAIL, 'UIQA לקוח', '"UIQA לקוח"')).toEqual({ status: 'recognized', logs: [] }));
  it('customer: Hebrew gershayim', async () => expect(await run('\u05f4UIQA לקוח\u05f4' + TAIL, 'UIQA לקוח', '\u05f4UIQA לקוח\u05f4')).toEqual({ status: 'recognized', logs: [] }));
  it('customer: unquoted exact evidence still accepted', async () => expect((await run('UIQA לקוח' + TAIL, 'UIQA לקוח', 'UIQA לקוח')).status).toBe('recognized'));
  it('supplier: unquoted baseline is recognized', async () => expect((await run('UIQA ספק' + TAIL, 'UIQA ספק', 'UIQA ספק', 'payment.supplier')).status).toBe('recognized'));
  it('supplier: straight quotes, exact owned name', async () => expect(await run('"UIQA ספק"' + TAIL, 'UIQA ספק', '"UIQA ספק"', 'payment.supplier')).toEqual({ status: 'recognized', logs: [] }));
  it('supplier: quoted evidence with extra words is refused', async () => expect((await run('"UIQA ספק"' + TAIL, 'UIQA ספק', 'UIQA ספק" שילם', 'payment.supplier')).status).not.toBe('recognized'));
  const refused: [string, string, string, string][] = [
    ['evidence with extra words', '"UIQA לקוח"' + TAIL, 'UIQA לקוח', 'UIQA לקוח" שילם'],
    ['unmatched trailing quote', '"UIQA לקוח' + TAIL, 'UIQA לקוח', '"UIQA לקוח'],
    ['double wrap', '""UIQA לקוח""' + TAIL, 'UIQA לקוח', '""UIQA לקוח""'],
    ['mismatched quote types', '"UIQA לקוח\u05f4' + TAIL, 'UIQA לקוח', '"UIQA לקוח\u05f4'],
    ['value itself quoted', '"UIQA לקוח"' + TAIL, '"UIQA לקוח"', '"UIQA לקוח"'],
    ['quoted other customer as evidence for the right value', '"UIQA דנה Cohen"' + TAIL, 'UIQA לקוח', '"UIQA דנה Cohen"'],
    ['quoted evidence absent from the text', 'UIQA לקוח' + TAIL, 'UIQA לקוח', '"UIQA לקוח"'],
    ['two separately quoted tokens', '"UIQA" "לקוח"' + TAIL, 'UIQA לקוח', '"UIQA" "לקוח"'],
    ['shortened value with quoted full evidence', '"UIQA לקוח"' + TAIL, 'UIQA', '"UIQA לקוח"'],
  ];
  for (const [name, text, v, e] of refused) it('refused: ' + name, async () => expect((await run(text, v, e)).status).not.toBe('recognized'));
  it('unwrapQuotes helper: one matching pair only', () => {
    expect(unwrapQuotes('"x y"')).toBe('x y'); expect(unwrapQuotes('\u05f4x y\u05f4')).toBe('x y');
    expect(unwrapQuotes('x y')).toBe('x y'); expect(unwrapQuotes('"x y')).toBe('"x y'); expect(unwrapQuotes('"x y\u05f4')).toBe('"x y\u05f4'); expect(unwrapQuotes('""')).toBe('""');
  });
});
