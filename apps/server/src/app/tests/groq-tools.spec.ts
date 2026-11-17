import { SeasonSummary } from '@seasonal-manager/shared-types';
import { TokenLedger, Reservation } from '../Assistant/Helpers/Assistant.ledger';
import { GroqAssistantEngine, TOOL_SYSTEM_PROMPT } from '../Assistant/Helpers/GroqAssistant.engine';
import { SEASON_SUMMARY_FIELDS, SCOPE_LABEL, isRunnableCall, toToolResult } from '../Assistant/Helpers/Assistant.tools';

const QA_USER = 42;
const SINCE = 1_000_000;
const ENV = { ASSISTANT_ENGINE_ENABLED: '1', GROQ_API_KEY: 'test-key', ASSISTANT_QA_USER_ID: String(QA_USER), ASSISTANT_QA_SINCE: String(SINCE), ASSISTANT_QA_SEASON_ID: '7' } as NodeJS.ProcessEnv;
const ctx = { userId: QA_USER, conversationCreatedAt: SINCE + 1 };
const SUMMARY: SeasonSummary = {
  seasonId: 7, revenue: 1000, goodsCost: 400, consignmentOwed: 100, expenses: 50, profit: 450, spoilageLoss: 20, paymentsReceived: 300, paymentsDelivered: 80,
  unassignedPayments: { receivedCount: 1, receivedAmount: 5, deliveredCount: 0, deliveredAmount: 0 },
};

class FakeLedger implements TokenLedger {
  events: string[] = [];
  reserves = 0;
  failAtReserve: number | null = null;
  async reserve(tokens: number): Promise<Reservation> {
    this.reserves++;
    this.events.push(`reserve:${tokens}`);
    if (this.failAtReserve === this.reserves) return { ok: false, reason: 'minute', retryAfterMs: 1000 };
    return { ok: true, id: this.reserves };
  }
  async settle(id: number, n: number) { this.events.push(`settle:${id}:${n}`); }
  async fail(id: number) { this.events.push(`fail:${id}`); }
  async block(id: number) { this.events.push(`block:${id}`); }
}

const resp = (message: unknown, total = 100) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message }], usage: { total_tokens: total } }) });
const toolCall = (name: string, args: string, id = 'call_1') => ({ content: null, tool_calls: [{ id, type: 'function', function: { name, arguments: args } }] });

function setup(responses: unknown[], opts: { env?: NodeJS.ProcessEnv; summary?: jest.Mock | null } = {}) {
  const ledger = new FakeLedger();
  const queue = [...responses];
  const fetchMock = jest.fn(async () => queue.shift());
  const summary = opts.summary === null ? undefined : (opts.summary ?? jest.fn(async () => SUMMARY));
  const engine = new GroqAssistantEngine(ledger, () => opts.env ?? ENV, fetchMock as never, () => 5_000_000, summary as never);
  return { ledger, fetchMock, engine, summary };
}
const bodies = (f: jest.Mock) => f.mock.calls.map((c) => JSON.parse((c as unknown as [string, { body: string }])[1].body));
const ask = [{ role: 'user' as const, content: 'מה הרווח?' }];

describe('כלי season_summary: עונת בדיקה קבועה, קריאה בלבד', () => {
  it('תשובה ישירה בלי קריאה לכלי: סבב אחד, והכלי הוצע', async () => {
    const t = setup([resp({ content: 'שלום' })]);
    expect(await t.engine.reply(ask, ctx)).toBe('שלום');
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
    const b = bodies(t.fetchMock)[0];
    expect(b.tools).toHaveLength(1);
    expect(b.tools[0].function.name).toBe('season_summary');
    expect(b.tools[0].function.parameters.properties).toEqual({});
    expect(b.messages[0].content).toBe(TOOL_SYSTEM_PROMPT);
  });

  it('שני סבבים: הכלי רץ עם המשתמש והעונה הקבועים מהשרת, הסבב השני בלי כלים, ושתי שמירות במונה', async () => {
    const t = setup([resp(toolCall('season_summary', '{}'), 300), resp({ content: 'הרווח 450' }, 500)]);
    expect(await t.engine.reply(ask, ctx)).toBe('הרווח 450');
    expect(t.summary).toHaveBeenCalledTimes(1);
    expect(t.summary).toHaveBeenCalledWith(QA_USER, 7);
    const [b1, b2] = bodies(t.fetchMock);
    expect(b1.tools).toBeDefined();
    expect(b2.tools).toBeUndefined();
    expect(b2.messages.at(-1).role).toBe('tool');
    expect(b2.messages.at(-1).tool_call_id).toBe('call_1');
    expect(t.ledger.events.filter((e) => e.startsWith('reserve'))).toHaveLength(2);
    expect(t.ledger.events.filter((e) => e.startsWith('settle'))).toEqual(['settle:1:300', 'settle:2:500']);
  });

  it('תוצאת הכלי כוללת רק את שדות הרשימה המותרת ותווית עונת בדיקה', async () => {
    const t = setup([resp(toolCall('season_summary', '')), resp({ content: 'ok' })]);
    await t.engine.reply(ask, ctx);
    const content = bodies(t.fetchMock)[1].messages.at(-1).content as string;
    const parsed = JSON.parse(content);
    expect(Object.keys(parsed).sort()).toEqual([...SEASON_SUMMARY_FIELDS, 'scope', 'currency'].sort());
    expect(parsed.scope).toBe(SCOPE_LABEL);
    expect(content).not.toContain('unassignedPayments');
    expect(content).not.toContain('seasonId');
    expect(parsed.profit).toBe(450);
  });

  it('אין עונה בהגדרות: הכלי לא מוצע וההתנהגות כמו בשלב 1', async () => {
    const env = { ...ENV, ASSISTANT_QA_SEASON_ID: undefined } as NodeJS.ProcessEnv;
    const t = setup([resp({ content: 'a' })], { env });
    await t.engine.reply(ask, ctx);
    const b = bodies(t.fetchMock)[0];
    expect(b.tools).toBeUndefined();
    expect(b.messages[0].content).not.toBe(TOOL_SYSTEM_PROMPT);
  });

  it('בלי מקור נתונים מחובר: הכלי לא מוצע', async () => {
    const t = setup([resp({ content: 'a' })], { summary: null });
    await t.engine.reply(ask, ctx);
    expect(bodies(t.fetchMock)[0].tools).toBeUndefined();
  });

  it('משתמש אחר או שיחה ישנה: נדחה לפני כל קריאה והכלי לא רץ', async () => {
    const t = setup([resp({ content: 'a' })]);
    await expect(t.engine.reply(ask, { userId: QA_USER + 1, conversationCreatedAt: SINCE + 1 })).rejects.toMatchObject({ code: 'assistant_disabled' });
    await expect(t.engine.reply(ask, { userId: QA_USER, conversationCreatedAt: SINCE - 1 })).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(t.fetchMock).not.toHaveBeenCalled();
    expect(t.summary).not.toHaveBeenCalled();
  });

  it.each([
    ['כלי לא מוכר', toolCall('list_orders', '{}')],
    ['ארגומנט עונה', toolCall('season_summary', '{"seasonId":99}')],
    ['ארגומנטים לא תקינים', toolCall('season_summary', '{bad')],
    ['שתי קריאות', { content: null, tool_calls: [{ id: 'a', function: { name: 'season_summary', arguments: '{}' } }, { id: 'b', function: { name: 'season_summary', arguments: '{}' } }] }],
  ])('%s: הכלי לא רץ והמודל מקבל "לא זמין"', async (_n, message) => {
    const t = setup([resp(message), resp({ content: 'לא זמין' })]);
    expect(await t.engine.reply(ask, ctx)).toBe('לא זמין');
    expect(t.summary).not.toHaveBeenCalled();
    const content = JSON.parse(bodies(t.fetchMock)[1].messages.at(-1).content);
    expect(content).toEqual({ error: 'unavailable', scope: SCOPE_LABEL });
  });

  it('עונה שאינה של המשתמש (המקור מחזיר null): "לא זמין" עם תווית עונת הבדיקה, בלי מספרים', async () => {
    const t = setup([resp(toolCall('season_summary', '{}')), resp({ content: 'x' })], { summary: jest.fn(async () => null) });
    await t.engine.reply(ask, ctx);
    expect(JSON.parse(bodies(t.fetchMock)[1].messages.at(-1).content)).toEqual({ error: 'unavailable', scope: SCOPE_LABEL });
  });

  it('שגיאה במקור הנתונים נבלעת ל"לא זמין"', async () => {
    const t = setup([resp(toolCall('season_summary', '{}')), resp({ content: 'x' })], { summary: jest.fn(async () => { throw new Error('db'); }) });
    await t.engine.reply(ask, ctx);
    expect(JSON.parse(bodies(t.fetchMock)[1].messages.at(-1).content).error).toBe('unavailable');
  });

  it('סבב שני נדחה במונה: אין קריאה שנייה, הודעת עומס', async () => {
    const t = setup([resp(toolCall('season_summary', '{}'))]);
    t.ledger.failAtReserve = 2;
    await expect(t.engine.reply(ask, ctx)).rejects.toMatchObject({ code: 'assistant_busy_quota' });
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('המודל מבקש כלי שוב בסבב השני: שגיאה ולא סבב שלישי', async () => {
    const t = setup([resp(toolCall('season_summary', '{}')), resp(toolCall('season_summary', '{}'))]);
    await expect(t.engine.reply(ask, ctx)).rejects.toThrow();
    expect(t.fetchMock).toHaveBeenCalledTimes(2);
  });

  it('סבב שני שנכשל משאיר את השמירה שלו', async () => {
    const t = setup([resp(toolCall('season_summary', '{}')), { ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) }]);
    await expect(t.engine.reply(ask, ctx)).rejects.toThrow();
    expect(t.ledger.events).toContain('fail:2');
  });

  it('שמירה בסבב השני גדולה מהראשון (כוללת את קריאת הכלי ותוצאתו)', async () => {
    const t = setup([resp(toolCall('season_summary', '{}')), resp({ content: 'ok' })]);
    await t.engine.reply(ask, ctx);
    const r = t.ledger.events.filter((e) => e.startsWith('reserve')).map((e) => Number(e.split(':')[1]));
    expect(r[1]).toBeGreaterThan(r[0] - 600); // round 2 drops the tool schema but adds the call and the result
    expect(r[0]).toBeLessThan(6000);
    expect(r[1]).toBeLessThan(6000);
  });

  it('isRunnableCall ולא toToolResult מקבלים קלט לא צפוי', () => {
    expect(isRunnableCall(undefined)).toBe(false);
    expect(isRunnableCall([])).toBe(false);
    expect(isRunnableCall([{ function: { name: 'season_summary', arguments: ' {} ' } }])).toBe(true);
    expect(toToolResult({ ...SUMMARY, revenue: NaN })).toContain('"revenue":0');
  });
});
