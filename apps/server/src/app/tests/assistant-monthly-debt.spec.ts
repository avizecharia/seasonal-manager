/**
 * Hebrew acceptance corpus for the two read-only assistant operations monthly_sales and
 * customer_debt. Mirrors assistant-request.spec.ts: real engine, signed request-state, mock
 * fetchers; recognized forms must make ZERO provider calls. Fixture season ranges:
 * 71 = Sep 2024-Apr 2025, 72 = Sep 2025-Apr 2026 (Israel wall dates).
 */
import { AssistantAnswer, AssistantHistoryItem } from '../Assistant/Helpers/Assistant.engine';
import { GroqAssistantEngine } from '../Assistant/Helpers/GroqAssistant.engine';
import { TokenLedger } from '../Assistant/Helpers/Assistant.ledger';
import { RequestState, requestState, requestStateMarker } from '../Assistant/Helpers/Assistant.request';
import { AssistantSeason } from '../Assistant/Helpers/Assistant.season';
import { prepareMonthlySales, renderMonthlySalesGrouped, renderMonthlySalesMonth, monthAnchorOf, monthLabel } from '../Assistant/Helpers/Assistant.monthly';
import { prepareCustomerDebts, renderCustomerDebts, DEBT_MAX_ROWS } from '../Assistant/Helpers/Assistant.debt';
import { prepareLowStock, renderLowStock, LOW_STOCK_MAX_ROWS } from '../Assistant/Helpers/Assistant.lowstock';

const seasons: AssistantSeason[] = [
  { id: 71, name: 'ארכיון הזמנות 2025', year: 2025, categoryId: 1, startDate: Date.parse('2024-09-01T00:00:00Z'), endDate: Date.parse('2025-04-30T00:00:00Z') },
  { id: 72, name: 'ארכיון הזמנות 2026', year: 2026, categoryId: 1, startDate: Date.parse('2025-09-01T00:00:00Z'), endDate: Date.parse('2026-04-30T00:00:00Z') },
];
const stateAuth = { secret: 'local-only-state-signing-fixture-12345', owner: 42, since: 1000 };
const enabled = { AUTH_SECRET: stateAuth.secret, ASSISTANT_ENGINE_ENABLED: '1', GROQ_API_KEY: 'local-fake-only', ASSISTANT_QA_USER_ID: '42', ASSISTANT_QA_SINCE: '1000', ASSISTANT_QA_UNTIL: '1201000', ASSISTANT_QA_SEASON_IDS: '71,72' };
const ctx = { userId: 42, conversationCreatedAt: 1001, currentSeasonId: 72 };
const history = (q: string, s?: RequestState): AssistantHistoryItem[] => [...(s ? [{ role: 'assistant' as const, content: requestStateMarker(s, stateAuth) }] : []), { role: 'user', content: q }];

function setup(env: NodeJS.ProcessEnv = enabled, now = 2000) {
  const transport = jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: '{}' } }], usage: { total_tokens: 1 } }) }));
  const summary = jest.fn(async () => null);
  const inventory = jest.fn(async () => []);
  const monthly = jest.fn(async (_u: number, seasonId: number, month: { m: number; y: number } | null) =>
    month ? [{ monthAnchor: monthAnchorOf(month.y, month.m), revenue: 250.5, transactions: 3 }]
          : [{ monthAnchor: monthAnchorOf(2026, 1), revenue: 100, transactions: 1 }, { monthAnchor: monthAnchorOf(2026, 2), revenue: 250.5, transactions: 3 }]);
  const lowStock = jest.fn(async (_u: number, seasonId: number) => [
    { productName: 'אתרוג', speciesLabel: '', gradeLabel: 'מהודר', availableBoxes: 0, threshold: 0 },
    { productName: 'לולב', speciesLabel: '', gradeLabel: '', availableBoxes: 2, threshold: seasonId === 71 ? 1 : 3 },
    { productName: 'הדס', speciesLabel: '', gradeLabel: '', availableBoxes: 9, threshold: 1 }, // not low: dropped by prepare
  ]);
  const debts = jest.fn(async () => [
    { id: 9, name: 'דני', balance: 1250, pendingChecks: 500 },
    { id: 10, name: 'משה', balance: 0, pendingChecks: 0 },
    { id: 11, name: 'אבי', balance: -100, pendingChecks: 0 },
  ]);
  const ledger: TokenLedger = { reserve: jest.fn(async () => ({ ok: true as const, id: 1 })), settle: jest.fn(async () => undefined), fail: jest.fn(async () => undefined), block: jest.fn(async () => undefined) };
  const catalogRead = jest.fn(async () => seasons);
  const engine = new GroqAssistantEngine(ledger, () => env, transport, () => now, summary, inventory, catalogRead, monthly, debts, lowStock);
  return { engine, transport, monthly, debts, lowStock, summary, inventory };
}
const answer = async (s: ReturnType<typeof setup>, q: string, state?: RequestState) => s.engine.reply(history(q, state), ctx) as Promise<AssistantAnswer>;
const decoded = (a: AssistantAnswer) => requestState([{ role: 'assistant', content: a.providerText }, { role: 'user', content: 'next' }], seasons, stateAuth);
const nothingFetched = (s: ReturnType<typeof setup>) => {
  for (const f of [s.monthly, s.debts, s.lowStock, s.summary, s.inventory]) expect(f).not.toHaveBeenCalled();
  expect(s.transport).not.toHaveBeenCalled();
};

describe('monthly_sales + customer_debt resolver corpus', () => {
  it.each([
    ['כמה מכרתי בספטמבר 2025?', 72, { m: 9, y: 2025 }],
    ['תציג מכירות של ספטמבר 2024', 71, { m: 9, y: 2024 }],
    ['כמה מכרתי באוקטובר 2024', 71, { m: 10, y: 2024 }],
  ] as const)('accepted single-month, the month picks its season by range: %s', async (q, seasonId, month) => {
    const s = setup();
    const a = await answer(s, q);
    expect(decoded(a).success?.operation).toBe('monthly_sales');
    expect(decoded(a).success?.seasonId).toBe(seasonId);
    expect(decoded(a).success?.month).toEqual({ ...month, explicitYear: true });
    expect(s.monthly).toHaveBeenCalledWith(42, seasonId, month);
    expect(s.transport).not.toHaveBeenCalled();
    expect(a.text).toContain('נתוני דמה בלבד');
  });
  it('כמה מכרתי החודש? resolves the current Israel month at the injected clock, never the model', async () => {
    // 2025-09-15T10:00Z is 13:00 in Jerusalem -> September 2025, inside season 72.
    const t0 = Date.parse('2025-09-15T10:00:00Z');
    const env = { ...enabled, ASSISTANT_QA_SINCE: String(t0 - 1000), ASSISTANT_QA_UNTIL: String(t0 + 60000) };
    const auth = { ...stateAuth, since: t0 - 1000 };
    const s = setup(env, t0);
    const a = await s.engine.reply([{ role: 'user', content: 'כמה מכרתי החודש?' }], { ...ctx, conversationCreatedAt: t0 - 500 }) as AssistantAnswer;
    const state = requestState([{ role: 'assistant', content: a.providerText }, { role: 'user', content: 'next' }], seasons, auth);
    expect(state.success?.operation).toBe('monthly_sales');
    expect(state.success?.month).toEqual({ m: 9, y: 2025, explicitYear: true });
    expect(s.monthly).toHaveBeenCalledWith(42, 72, { m: 9, y: 2025 });
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each([
    ['מכירות לפי חודש', 72],
    ['סיכום מכירות חודשי של 2025', 71],
    ['תציג מכירות חודשיות בעונה האחרת', 71],
  ] as const)('accepted grouped: %s', async (q, seasonId) => {
    const s = setup();
    const a = await answer(s, q);
    expect(decoded(a).success?.operation).toBe('monthly_sales');
    expect(decoded(a).success?.month).toBeNull();
    expect(s.monthly).toHaveBeenCalledWith(42, seasonId, null);
    expect(s.transport).not.toHaveBeenCalled();
    expect(a.text).toContain('ינואר 2026');
    expect(a.text).toContain('פברואר 2026');
  });
  it('yearless month derives its year from the selected season range', async () => {
    const s = setup();
    const a = await answer(s, 'כמה מכרתי בספטמבר של ארכיון הזמנות 2025');
    expect(decoded(a).success?.month).toEqual({ m: 9, y: 2024, explicitYear: false });
    expect(s.monthly).toHaveBeenCalledWith(42, 71, { m: 9, y: 2024 });
  });
  it('yearless month outside the named season never fetches', async () => {
    const s = setup();
    const a = await answer(s, 'כמה מכרתי ביולי של ארכיון הזמנות 2025');
    expect(a.text).toContain('לא נמצא בטווח העונה');
    nothingFetched(s);
  });
  it('continuation re-derives a season-relative month against the newly selected season', async () => {
    const s = setup();
    const first = await answer(s, 'כמה מכרתי בספטמבר של ארכיון הזמנות 2026'); // Sep 2025, season 72
    expect(s.monthly).toHaveBeenCalledWith(42, 72, { m: 9, y: 2025 });
    const again = await s.engine.reply(
      [{ role: 'user', content: 'כמה מכרתי בספטמבר של ארכיון הזמנות 2026' }, { role: 'assistant', content: first.providerText }, { role: 'user', content: 'ומה בעונה הקודמת?' }],
      ctx,
    ) as AssistantAnswer;
    expect(decoded(again).success?.seasonId).toBe(71);
    expect(decoded(again).success?.month).toEqual({ m: 9, y: 2024, explicitYear: false });
    expect(s.monthly).toHaveBeenLastCalledWith(42, 71, { m: 9, y: 2024 });
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each(['מי חייב לי כסף?', 'כמה חייבים לי?', 'תציג חובות לקוחות', 'סיכום חובות'] as const)('accepted debt: %s', async (q) => {
    const s = setup();
    const a = await answer(s, q);
    expect(decoded(a).success?.operation).toBe('customer_debt');
    expect(decoded(a).success?.month).toBeNull();
    expect(s.debts).toHaveBeenCalledWith(42);
    expect(s.transport).not.toHaveBeenCalled();
    expect(a.text).toContain('יתרת כל העונות');
    expect(a.text).toContain('דני');
    expect(a.text).not.toContain('משה'); // zero balance is not a debt
    expect(a.text).not.toContain('אבי'); // negative balance is not a debt
  });
  it.each([
    'אל תציג חובות', 'בלי מכירות חודשיות', 'כמה מכרתי בספטמבר 2019?', 'כמה מכרתי בספטמבר ובאוקטובר?',
    'מי חייב לי כסף בעונה הקודמת?', 'כמה חייבים לי בעונה 2026?', 'תמחק חובות', 'תעדכן מכירות של ספטמבר',
    'כמה מכרתי החודש ותציג מלאי', 'כמה מכרתי בחודש הבא?', 'show monthly sales', 'כמה מכרתי?',
  ] as const)('must not fetch: %s', async (q) => {
    const s = setup();
    await answer(s, q);
    nothingFetched(s);
  });
  it('season-flavored debt requests get the fixed all-seasons explanation', async () => {
    const s = setup();
    const a = await answer(s, 'מי חייב לי כסף בעונה הקודמת?');
    expect(a.text).toContain('יתרת כל העונות');
    nothingFetched(s);
  });
  it('debt continuation never re-fetches per season', async () => {
    const s = setup();
    const first = await answer(s, 'מי חייב לי כסף?');
    const again = await s.engine.reply([{ role: 'user', content: 'מי חייב לי כסף?' }, { role: 'assistant', content: first.providerText }, { role: 'user', content: 'ומה בעונה האחרת?' }], ctx) as AssistantAnswer;
    expect(again.text).toContain('כל העונות');
    expect(s.debts).toHaveBeenCalledTimes(1);
    expect(s.transport).not.toHaveBeenCalled();
  });
  it('debt answer carries no season header, only the fake-data label', async () => {
    const s = setup();
    const a = await answer(s, 'מי חייב לי כסף?');
    expect(a.text).toContain('נתוני דמה בלבד');
    expect(a.text).not.toContain('עונה:');
  });
  it('a failed monthly read yields the fixed failure text and no success state', async () => {
    const s = setup();
    s.monthly.mockRejectedValueOnce(new Error('fixture'));
    const a = await answer(s, 'כמה מכרתי בספטמבר 2025?');
    expect(a.text).toContain('לא הצלחתי לקרוא');
    expect(decoded(a).success).toBeNull();
    expect(decoded(a).pending?.operation).toBe('monthly_sales');
  });
});

describe('low_stock resolver corpus', () => {
  it.each([
    ['מה חסר במלאי?', 72],
    ['מלאי נמוך', 72],
    ['תציג מלאי נמוך של 2025', 71],
    ['מוצרים במלאי נמוך בעונה האחרת', 71],
  ] as const)('accepted low stock: %s', async (q, seasonId) => {
    const s = setup();
    const a = await answer(s, q);
    expect(decoded(a).success?.operation).toBe('low_stock');
    expect(decoded(a).success?.month).toBeNull();
    expect(s.lowStock).toHaveBeenCalledWith(42, seasonId);
    expect(s.transport).not.toHaveBeenCalled();
    expect(a.text).toContain('אתרוג');
    expect(a.text).not.toContain('הדס'); // above threshold: never listed as low
  });
  it('low stock follows a season continuation like inventory does', async () => {
    const s = setup();
    const first = await answer(s, 'מלאי נמוך');
    const again = await s.engine.reply(
      [{ role: 'user', content: 'מלאי נמוך' }, { role: 'assistant', content: first.providerText }, { role: 'user', content: 'ומה בעונה הקודמת?' }],
      ctx,
    ) as AssistantAnswer;
    expect(decoded(again).success?.operation).toBe('low_stock');
    expect(decoded(again).success?.seasonId).toBe(71);
    expect(s.lowStock).toHaveBeenLastCalledWith(42, 71);
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each(['מלאי נמוך של 2024', 'מה חסר במלאי של ארכיון הזמנות', 'תמחק מלאי נמוך', 'אל תציג מלאי נמוך'] as const)('must not fetch: %s', async (q) => {
    const s = setup();
    await answer(s, q);
    nothingFetched(s);
  });
});

describe('prepare/render units', () => {
  it('prepareMonthlySales drops non-numeric rows and counts them', () => {
    const v = prepareMonthlySales([{ monthAnchor: monthAnchorOf(2026, 9), revenue: 10.007, transactions: 2 }, { monthAnchor: Number.NaN, revenue: 5, transactions: 1 }]);
    expect(v.rows).toHaveLength(1);
    expect(v.rows[0].revenue).toBe(10.01);
    expect(v.invalidRows).toBe(1);
  });
  it('month anchors round-trip through the wall-as-UTC convention', () => {
    expect(monthLabel(monthAnchorOf(2026, 9))).toBe('ספטמבר 2026');
  });
  it('renderMonthlySalesMonth names the requested month when empty', () => {
    expect(renderMonthlySalesMonth(prepareMonthlySales([]), 'ספטמבר 2026', 'בדיקה')).toContain('ספטמבר 2026');
  });
  it('renderMonthlySalesGrouped lists months ascending', () => {
    const v = prepareMonthlySales([{ monthAnchor: monthAnchorOf(2026, 9), revenue: 2, transactions: 1 }, { monthAnchor: monthAnchorOf(2026, 8), revenue: 1, transactions: 1 }]);
    const text = renderMonthlySalesGrouped(v, 'בדיקה');
    expect(text.indexOf('אוגוסט 2026')).toBeLessThan(text.indexOf('ספטמבר 2026'));
  });
  it('prepareCustomerDebts keeps only positive balances, totals all debtors, sorts desc', () => {
    const rows = [
      { id: 1, name: 'א', balance: 0, pendingChecks: 0 },
      { id: 2, name: 'ב', balance: 300, pendingChecks: 50 },
      { id: 3, name: 'ג', balance: -20, pendingChecks: 0 },
      { id: 4, name: 'ד', balance: 900, pendingChecks: 0 },
    ];
    const v = prepareCustomerDebts(rows as never);
    expect(v.totalDebtors).toBe(2);
    expect(v.totalDebt).toBe(1200);
    expect(v.items.map((i) => i.name)).toEqual(['ד', 'ב']);
  });
  it('prepareCustomerDebts caps rows and marks truncation', () => {
    const rows = Array.from({ length: DEBT_MAX_ROWS + 5 }, (_, i) => ({ id: i, name: `ל${i}`, balance: i + 1, pendingChecks: 0 }));
    const v = prepareCustomerDebts(rows as never);
    expect(v.returnedRows).toBe(DEBT_MAX_ROWS);
    expect(v.truncated).toBe(true);
  });
  it('renderCustomerDebts shows pending checks separately and never phones/emails', () => {
    const v = prepareCustomerDebts([{ id: 1, name: 'דני', balance: 1250, pendingChecks: 500, phone: '050-1', email: 'a@b.c' } as never]);
    const text = renderCustomerDebts(v, 'בדיקה');
    expect(text).toContain("צ'קים דחויים שטרם נפרעו");
    expect(text).not.toContain('050-1');
    expect(text).not.toContain('a@b.c');
  });
  it('renderCustomerDebts empty state names the all-seasons scope', () => {
    expect(renderCustomerDebts(prepareCustomerDebts([]), 'בדיקה')).toContain('יתרת כל העונות');
  });
  it('prepareLowStock keeps only rows at/below threshold, threshold 0 means sold out only', () => {
    const v = prepareLowStock([
      { productName: 'א', availableBoxes: 0, threshold: 0 },
      { productName: 'ב', availableBoxes: 1, threshold: 0 }, // not low: above threshold 0
      { productName: 'ג', availableBoxes: 2, threshold: 3 },
      { productName: 'ד', availableBoxes: Number.NaN, threshold: 1 },
      { productName: 'ה', availableBoxes: -1, threshold: 1 },
    ]);
    expect(v.items.map((i) => i.product)).toEqual(['א', 'ג']); // emptiest first
    expect(v.invalidRows).toBe(3);
  });
  it('prepareLowStock caps rows and renderLowStock shows cartons and threshold, never ids or prices', () => {
    const rows = Array.from({ length: LOW_STOCK_MAX_ROWS + 3 }, (_, i) => ({ productName: `מ${i}`, availableBoxes: 0, threshold: 2, productId: i, price: 999 } as never));
    const v = prepareLowStock(rows);
    expect(v.returnedRows).toBe(LOW_STOCK_MAX_ROWS);
    expect(v.truncated).toBe(true);
    const text = renderLowStock(prepareLowStock([{ productName: 'אתרוג', gradeLabel: 'מהודר', availableBoxes: 1, threshold: 2 }]), 'בדיקה');
    expect(text).toContain('זמין');
    expect(text).toContain('ארגזים');
    expect(text).toContain('סף התראה');
    expect(text).toContain('מהודר');
    expect(text).not.toContain('999');
  });
  it('renderLowStock empty state is explicit', () => {
    expect(renderLowStock(prepareLowStock([]), 'בדיקה')).toContain('אין מוצרים במלאי נמוך');
  });
});

// Planned int-spec (assistant-monthly-debt.int.spec.ts, embedded postgres), lands with the
// canonical money contract from the threshold work:
// - AssistantMonthlyDal.monthlySales grouped + single-month vs hand-computed fixture across two
//   seasons and two users (tenant isolation), draft excluded, multi-product transaction once.
// - SQL/TS money parity vs the shared money functions once the settled rounding rule exists
//   (incl. consignment per-line agorot behavior). Not pinned before the contract lands.
// - currentUserId outside a request context -> UnauthorizedException, never a cross-user read.
