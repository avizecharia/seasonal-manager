import { Logger } from '@nestjs/common';
import { GoodsType, OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { AssistantActionRouter } from './AssistantAction.router';
import { CustomerEntity, ProductEntity, SaleEntity, SeasonEntity, SupplierEntity, BoxEntity, PurchaseEntity, PaymentEntity } from '../../entities/entities';

// Offline repro of the hosted 22:28-22:31 run: a model-shaped envelope goes through the real
// router, bridge and business resolver on an in-memory fake. No provider, no database, no network.
const season = { id: 13, name: 'UIQA קטגוריה 2026', categoryId: 9, userId: 11 };
const customer = { id: 17, name: 'UIQA לקוח', userId: 11, archivedAt: null };
const supplier = { id: 10, name: 'UIQA ספק', userId: 11, archivedAt: null };
const product = { id: 14, name: 'UIQA ענבים', supplierId: 10, categoryId: 9, basePrice: 12, userId: 11 };
const box = { id: 5, productId: 14, seasonId: 13, userId: 11, itemCount: 10, product, goodsReceipt: { type: GoodsType.Regular } };
// Real dev dummy data (read-only query 22:40): order 130 = on_spot active, order 132 = pre_order active and ALREADY PICKED UP, both customer 17.
const spot = { id: 130, customerId: 17, customer, mode: SaleMode.OnSpot, seasonId: 13, userId: 11, transactionId: 't-spot', boxId: 5, box, status: OrderStatus.Active, pickedUp: false };
const preOrder = { id: 132, customerId: 17, customer, mode: SaleMode.PreOrder, seasonId: 13, userId: 11, transactionId: 't-pre', boxId: 5, box, status: OrderStatus.Active, pickedUp: true };
// Parity with the real dev dummy rows of owner 11 (read-only query 22:43): all customers, suppliers, products, seasons.
const realCustomers = [{ id: 13, name: 'לקוח דמה', userId: 11, archivedAt: null }, customer, { id: 24, name: 'UIQA דנה Cohen', userId: 11, archivedAt: null }];
const realSuppliers = [{ id: 8, name: 'ספק דמה', userId: 11, archivedAt: null }, supplier, { id: 18, name: 'UIQA ספק Fresh Farm', userId: 11, archivedAt: null }];
const realProducts = [{ id: 9, name: 'ענב דמה', supplierId: 8, categoryId: 8, userId: 11 }, product, { id: 15, name: 'UIQA תפוזים', supplierId: 10, categoryId: 11, userId: 11 }, { id: 24, name: 'UIQA Kiwi', supplierId: 18, categoryId: 10, userId: 11 }];
const other = { id: 17, name: 'UIQA דמה אחר', userId: 11, archivedAt: null };
const openPre = { id: 140, customerId: 17, customer: other, mode: SaleMode.PreOrder, seasonId: 13, userId: 11, transactionId: 't-open', boxId: 5, box, status: OrderStatus.Active, pickedUp: false };
function router(envelope: unknown, sales: unknown[] = [spot, preOrder]) {
  const data = new Map<unknown, unknown[]>([[SeasonEntity, [{ id: 10, name: 'עונת דמה 2026', categoryId: 8, userId: 11 }, season, { id: 14, name: 'UIQA סגירה 2027', categoryId: 11, userId: 11 }, { id: 15, name: 'UIQA סגירה 2028', categoryId: 11, userId: 11 }]], [CustomerEntity, realCustomers], [SupplierEntity, realSuppliers], [ProductEntity, realProducts], [BoxEntity, [box]], [SaleEntity, sales], [PurchaseEntity, []], [PaymentEntity, []]]);
  const m = { find: jest.fn(async (entity: unknown, opts?: { where?: { mode?: unknown } }) => (data.get(entity) ?? []).filter(r => opts?.where?.mode === undefined || (r as { mode?: unknown }).mode === undefined || (r as { mode?: unknown }).mode === opts.where.mode)), findOne: jest.fn(async () => null), query: jest.fn(async () => []), createQueryBuilder: jest.fn() };
  const ds = { ...m, manager: m } as never;
  const managed = { prepare: async () => undefined, enabled: () => true, interpret: async () => envelope } as never;
  return new AssistantActionRouter(ds, managed);
}
const f = (path: string, value: string | number | boolean | null, evidence = String(value)) => ({ path, value, evidence });
let warn: jest.SpyInstance;
beforeEach(() => { warn = jest.spyOn(Logger, 'warn').mockImplementation(() => undefined); });
afterEach(() => warn.mockRestore());
const events = () => warn.mock.calls.map(c => c[0] as Record<string, unknown>).filter(e => e && typeof e === 'object');

describe('model-lane rejections are observable as static codes only', () => {
  it('payment without a calendar date: domain refusal, logged with resolver and bridge codes', async () => {
    const text = 'UIQA לקוח שילם 50 שקל במזומן';
    const env = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל')] }] };
    const out = await router(env).interpret(text, 13, 11, 233);
    expect(out.status).toBe('clarification');
    expect(out.reply).toContain('בדיקות השרת לא אפשרו לאמת התאמה יחידה');
    const e = events();
    expect(e).toContainEqual({ event: 'assistant_business_rejection', code: 'payment_paid_date' });
    expect(e).toContainEqual({ event: 'assistant_resolution_rejection', code: 'resolver_rejected' });
    expect(JSON.stringify(e)).not.toContain('UIQA');
  });
  it('a throwing Logger.warn never alters the reply or skips the diagnostic callback', async () => {
    warn.mockImplementation(() => { throw new Error('log sink down'); });
    const env = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל')] }] };
    const r = router(env); const seen: string[] = [];
    (r as unknown as { businessResolutionDiagnostic?: (c: string) => void }).businessResolutionDiagnostic = c => { seen.push(c); };
    const out = await r.interpret('UIQA לקוח שילם 50 שקל במזומן', 13, 11, 233);
    expect(out.status).toBe('clarification');
    expect(out.reply).toContain('בדיקות השרת לא אפשרו לאמת התאמה יחידה');
    expect(seen).toContain('payment_paid_date');
  });
  it('payment with an explicit date resolves to a preview action', async () => {
    const text = 'UIQA לקוח שילם 50 שקל במזומן בתאריך 26.11.2026';
    const env = { outcome: 'propose', candidates: [{ kind: 'payment.customer', fields: [f('customer', 'UIQA לקוח'), f('method', 'cash', 'במזומן'), f('amount', 50, '50 שקל'), f('paidAt', '26.11.2026')] }] };
    const out = await router(env).interpret(text, 13, 11, 233);
    expect(out.status).toBe('recognized');
    expect(events().filter(x => String(x.event).includes('rejection'))).toEqual([]);
  });
  const cancel = (label = 'UIQA לקוח', evidence = label) => ({ outcome: 'propose', candidates: [{ kind: 'order.cancel', target: { label, evidence }, fields: [] }] });
  it.each(['בטל את ההזמנה של "UIQA לקוח"', 'בטל את ההזמנה של הלקוח "UIQA לקוח"'])('quoted explicit target passes clause binding; with the REAL dummy data the resolver refuses because order 132 is already picked up (order 130 is on_spot, excluded): %s', async text => {
    for (const evidence of ['UIQA לקוח', '"UIQA לקוח"']) {
      warn.mockClear();
      const out = await router(cancel('UIQA לקוח', evidence)).interpret(text, 13, 11, 232);
      expect(out.status).toBe('clarification');
      expect(events()).toEqual([{ event: 'assistant_resolution_rejection', code: 'resolver_rejected' }]);
    }
  });
  it.each(['בטל את ההזמנה של "UIQA לקוח"', 'בטל את ההזמנה של הלקוח "UIQA לקוח"', 'בטל את ההזמנה של UIQA לקוח'])('the same wording resolves to the one open pre-order when such an order exists (ideal envelope, either evidence form): %s', async text => {
    for (const evidence of ['UIQA לקוח', '"UIQA לקוח"'].filter(e => text.includes(e))) {
      const out = await router(cancel('UIQA לקוח', evidence), [spot, { ...openPre, customer }]).interpret(text, 13, 11, 232);
      expect(out.status).toBe('recognized');
      expect((out as { actions?: { targetId?: number }[] }).actions).toEqual([expect.objectContaining({ targetId: 140 })]);
    }
  });
  it('the extra word "מראש" before the quoted name breaks clause binding, so it is not used', async () => {
    const out = await router(cancel()).interpret('בטל את ההזמנה מראש של "UIQA לקוח"', 13, 11, 232);
    expect(out.status).toBe('clarification');
    expect(events()).toContainEqual({ event: 'assistant_resolution_rejection', code: 'clause_binding' });
  });
  it.each([
    'צור רכישה רגילה במצב טיוטה מספק בשם "UIQA ספק" עבור מוצר בשם "UIQA ענבים", 2 קרטונים, 10 יחידות בארגז, מחיר 60 לארגז',
    'צור רכישה רגילה טיוטה מספק בשם "UIQA ספק" עבור מוצר בשם "UIQA ענבים", 2 קרטונים, 10 יחידות בארגז, מחיר 60 לארגז',
  ])('purchase draft with every required fact in the text resolves to a preview: %s', async text => {
    const ev = (needle: string) => needle;
    const env = { outcome: 'propose', candidates: [{ kind: 'purchase.create', fields: [f('supplier', 'UIQA ספק'), f('type', 'regular', 'רכישה רגילה'), f('status', 'draft', 'טיוטה'), f('lines.0.product', 'UIQA ענבים'), f('lines.0.boxCount', 2, '2 קרטונים'), f('lines.0.itemsPerBox', 10, '10 יחידות בארגז'), f('lines.0.boxPrice', 60, ev('60 לארגז'))] }] };
    const out = await router(env).interpret(text, 13, 11, 234);
    expect(events().filter(x => String(x.event).includes('rejection'))).toEqual([]);
    expect(out.status).toBe('recognized');
  });
  it('the original purchase text lacks type and items-per-box, so a model envelope built from it is refused', async () => {
    const text = 'קניתי מהספק UIQA ספק 2 קרטונים UIQA ענבים במחיר 60 לקרטון, טיוטה';
    const env = { outcome: 'propose', candidates: [{ kind: 'purchase.create', fields: [f('supplier', 'UIQA ספק'), f('status', 'draft', 'טיוטה'), f('lines.0.product', 'UIQA ענבים'), f('lines.0.boxCount', 2, '2 קרטונים'), f('lines.0.boxPrice', 60, '60 לקרטון')] }] };
    const out = await router(env).interpret(text, 13, 11, 234);
    expect(out.status).toBe('clarification');
    expect(events().length).toBeGreaterThan(0);
  });
  it('model clarification result is logged with enum fields only (checked at the interpreter in its own spec)', async () => {
    const out = await router({ outcome: 'clarify', reason: 'missing' }).interpret('בטל את ההזמנה של UIQA לקוח', 13, 11, 232);
    expect(out.reply).toContain('המודל ציין שחסר מידע');
  });
});
