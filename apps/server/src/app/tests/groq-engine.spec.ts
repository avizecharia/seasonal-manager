import { AssistantRefusal } from '../Assistant/Helpers/Assistant.engine';
import { TokenLedger, Reservation } from '../Assistant/Helpers/Assistant.ledger';
import { GroqAssistantEngine, MAX_COMPLETION_TOKENS, PROMPT_TOKEN_CAP, SYSTEM_PROMPT, promptTokenBound, readGroqConfig } from '../Assistant/Helpers/GroqAssistant.engine';

const QA_USER = 42;
const SINCE = 1_000_000;
const ON = { ASSISTANT_ENGINE_ENABLED: '1', GROQ_API_KEY: 'test-key', ASSISTANT_QA_USER_ID: String(QA_USER), ASSISTANT_QA_SINCE: String(SINCE), ASSISTANT_QA_UNTIL: String(SINCE + 1_200_000) } as NodeJS.ProcessEnv;
const ctx = { userId: QA_USER, conversationCreatedAt: SINCE + 1 };

class FakeLedger implements TokenLedger {
  events: string[] = [];
  next: Reservation = { ok: true, id: 7 };
  async reserve(tokens: number) { this.events.push(`reserve:${tokens}`); return this.next; }
  async settle(id: number, n: number) { this.events.push(`settle:${id}:${n}`); }
  async fail(id: number) { this.events.push(`fail:${id}`); }
  async block(id: number, until: number) { this.events.push(`block:${id}:${until}`); }
}

const okResponse = (content: unknown, total: number | undefined = 120) => ({
  ok: true, status: 200, headers: { get: () => null },
  json: async () => ({ choices: [{ message: { content } }], usage: total === undefined ? undefined : { total_tokens: total } }),
});

function setup(env: NodeJS.ProcessEnv, respond: () => unknown | Promise<unknown> = () => okResponse('שלום')) {
  const ledger = new FakeLedger();
  const fetchMock = jest.fn(async () => respond());
  const engine = new GroqAssistantEngine(ledger, () => env, fetchMock as never, () => 1_001_000);
  return { ledger, fetchMock, engine };
}

describe('מנוע Groq: בטיחות ומכסות', () => {
  it('כבוי כברירת מחדל ולכל משתמש שאינו משתמש הבדיקה', async () => {
    expect(setup({}).engine.isEnabled(ctx)).toBe(false);
    expect(setup({ ...ON, ASSISTANT_ENGINE_ENABLED: undefined }).engine.isEnabled(ctx)).toBe(false);
    expect(setup({ ...ON, GROQ_API_KEY: '' }).engine.isEnabled(ctx)).toBe(false);
    expect(setup({ ...ON, ASSISTANT_QA_USER_ID: 'abc' }).engine.isEnabled(ctx)).toBe(false);
    const on = setup(ON);
    expect(on.engine.isEnabled(ctx)).toBe(true);
    expect(on.engine.isEnabled({ userId: QA_USER + 1, conversationCreatedAt: SINCE + 1 })).toBe(false);
    expect(on.engine.isEnabled()).toBe(false);
  });

  it('שיחה ישנה מזמן ההפעלה נדחית ולא נשלחת', async () => {
    const { engine, fetchMock, ledger } = setup(ON);
    expect(engine.isEnabled({ userId: QA_USER, conversationCreatedAt: SINCE - 1 })).toBe(false);
    await expect(engine.reply([{ role: 'user', content: 'שלום' }], { userId: QA_USER, conversationCreatedAt: SINCE - 1 })).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(ledger.events).toEqual([]);
  });

  it('שיחה ארוכה מעשרה סבבים או הודעה גדולה מדי נדחות לפני כל קריאה', async () => {
    const { engine, fetchMock } = setup(ON);
    const long = Array.from({ length: 22 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'א' }) as const);
    await expect(engine.reply(long, ctx)).rejects.toMatchObject({ code: 'assistant_test_limit' });
    await expect(engine.reply([{ role: 'user', content: 'א'.repeat(2000) }, { role: 'assistant', content: 'ב'.repeat(2000) }, { role: 'user', content: 'ג'.repeat(2000) }], ctx)).rejects.toMatchObject({ code: 'assistant_too_long' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('החסם על הפרומפט הוא חסם עליון: לפחות בייט אחד לכל טוקן, ועברית היא שני בייטים לאות', () => {
    const msgs = [{ content: 'שלום עולם' }];
    expect(promptTokenBound(msgs)).toBeGreaterThanOrEqual(Buffer.byteLength('שלום עולם', 'utf8'));
    expect(promptTokenBound([{ content: 'א'.repeat(100) }])).toBe(16 + 200 + 8);
  });

  it('הצלחה: שומר מקום לפני הקריאה, שולח בלי כלים, ומסדיר לפי השימוש האמיתי', async () => {
    const { engine, fetchMock, ledger } = setup(ON, () => okResponse('  תשובה  ', 345));
    const out = await engine.reply([{ role: 'user', content: 'מה זה מלאי?' }], ctx);
    expect(out).toBe('  תשובה  ');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { body: string; headers: Record<string, string> }];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.model).toBe('openai/gpt-oss-120b');
    expect(body.tools).toBeUndefined();
    expect(body.max_completion_tokens).toBe(MAX_COMPLETION_TOKENS);
    expect(body.messages).toEqual([{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: 'מה זה מלאי?' }]);
    expect(init.headers.authorization).toBe('Bearer test-key');
    const reserved = promptTokenBound(body.messages) + MAX_COMPLETION_TOKENS;
    expect(ledger.events).toEqual([`reserve:${reserved}`, 'settle:7:345']);
    expect(promptTokenBound(body.messages)).toBeLessThanOrEqual(PROMPT_TOKEN_CAP);
  });

  it('שימוש אמיתי גדול מהשמירה נרשם כפי שהוא', async () => {
    const { engine, ledger } = setup(ON, () => okResponse('ok', 99_999));
    await engine.reply([{ role: 'user', content: 'a' }], ctx);
    expect(ledger.events[1]).toBe('settle:7:99999');
  });

  it('מכסה מלאה: אין קריאה, והודעה מתאימה', async () => {
    const minute = setup(ON);
    minute.ledger.next = { ok: false, reason: 'minute', retryAfterMs: 30_000 };
    await expect(minute.engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toMatchObject({ code: 'assistant_busy_quota' });
    const day = setup(ON);
    day.ledger.next = { ok: false, reason: 'day', retryAfterMs: 1 };
    await expect(day.engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toMatchObject({ code: 'assistant_daily_cap' });
    expect(minute.fetchMock).not.toHaveBeenCalled();
    expect(day.fetchMock).not.toHaveBeenCalled();
  });

  it('429: חוסם עד retry-after, בלי ניסיון חוזר', async () => {
    const { engine, fetchMock, ledger } = setup(ON, () => ({ ok: false, status: 429, headers: { get: () => '12' }, json: async () => ({}) }));
    await expect(engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toBeInstanceOf(AssistantRefusal);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(ledger.events[1]).toBe(`block:7:${1_001_000 + 12_000}`);
  });

  it.each([
    ['שגיאת שרת', () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) })],
  ])('%s: השמירה נשארת בעינה והשגיאה נזרקת', async (_n, respond) => {
    const { engine, ledger } = setup(ON, respond as never);
    await expect(engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toThrow();
    expect(ledger.events.some((e) => e.startsWith('fail:7'))).toBe(true);
  });

  it.each([
    ['תשובה ריקה', () => okResponse('   ')],
    ['תשובה בלי תוכן', () => okResponse(undefined)],
  ])('%s: הקריאה הושלמה, אז השימוש האמיתי נרשם, והשגיאה נזרקת', async (_n, respond) => {
    const { engine, ledger } = setup(ON, respond as never);
    await expect(engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toThrow('empty answer');
    expect(ledger.events[1]).toBe('settle:7:120');
  });

  it('פסק זמן או שגיאת רשת: השמירה נשארת', async () => {
    const { engine, ledger } = setup(ON, () => { throw new Error('network'); });
    await expect(engine.reply([{ role: 'user', content: 'a' }], ctx)).rejects.toThrow('network');
    expect(ledger.events).toEqual([expect.stringMatching(/^reserve:/), 'fail:7']);
  });

  it('קריאת הגדרות: ברירת מחדל למודל וערכים לא תקינים כבויים', () => {
    expect(readGroqConfig({}).model).toBe('openai/gpt-oss-120b');
    expect(readGroqConfig({ ASSISTANT_QA_SINCE: '12x' }).qaSince).toBeNull();
  });
});
