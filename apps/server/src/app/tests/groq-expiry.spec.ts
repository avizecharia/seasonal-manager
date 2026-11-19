import { GroqAssistantEngine, QA_MAX_WINDOW_MS, readGroqConfig } from '../Assistant/Helpers/GroqAssistant.engine';
import { TokenLedger } from '../Assistant/Helpers/Assistant.ledger';

const start = 1_000_000;
const until = start + QA_MAX_WINDOW_MS;
const config = () => ({ ASSISTANT_ENGINE_ENABLED: '1', GROQ_API_KEY: 'mock-only', ASSISTANT_QA_USER_ID: '42', ASSISTANT_QA_SINCE: String(start), ASSISTANT_QA_UNTIL: String(until) });
const ctx = { userId: 42, conversationCreatedAt: start + 1 };
const history = [{ role: 'user' as const, content: 'שלום' }];
function setup(env: NodeJS.ProcessEnv = config(), time = start + 1) {
  let now = time;
  const ledger: TokenLedger = {
    reserve: jest.fn(async () => ({ ok: true as const, id: 1 })),
    fail: jest.fn(async () => undefined), settle: jest.fn(async () => undefined), block: jest.fn(async () => undefined),
  };
  const transport = jest.fn(async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: 'שלום' } }], usage: { total_tokens: 10 } }) }));
  return { env, ledger, transport, setTime: (n: number) => { now = n; }, engine: new GroqAssistantEngine(ledger, () => env, transport, () => now) };
}

describe('QA expiry, fake clock and mocked transport only', () => {
  it.each([start, start + 1, until - 1])('permits a valid window at %s', async (time) => {
    const s = setup(config(), time);
    expect(s.engine.isEnabled(ctx)).toBe(true);
    await expect(s.engine.reply(history, ctx)).resolves.toBe('שלום');
    expect(s.transport).toHaveBeenCalledTimes(1);
  });
  it.each([start - 1, until, until + 1, Number.NaN, Infinity, 1.5])('blocks outside a safe current time %s before reservation', async (time) => {
    const s = setup(config(), time);
    expect(s.engine.isEnabled(ctx)).toBe(false);
    await expect(s.engine.reply(history, ctx)).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(s.ledger.reserve).not.toHaveBeenCalled();
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each([undefined, '', 'abc', '-1', '0', '1.5', '1e6', '9007199254740992', String(start - 1), String(start), String(until + 1)])('fails closed for bad until %s', async (value) => {
    const s = setup({ ...config(), ASSISTANT_QA_UNTIL: value });
    expect(s.engine.isEnabled(ctx)).toBe(false);
    await expect(s.engine.reply(history, ctx)).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each([undefined, '', '0', '-1', 'abc', '9007199254740992'])('fails closed for bad since %s', (value) => {
    expect(setup({ ...config(), ASSISTANT_QA_SINCE: value }).engine.isEnabled(ctx)).toBe(false);
  });
  it('keeps wrong-user, absent identity and old conversation gates', async () => {
    const s = setup();
    for (const c of [undefined, { ...ctx, userId: 7 }, { ...ctx, conversationCreatedAt: start - 1 }]) {
      expect(s.engine.isEnabled(c)).toBe(false);
      await expect(s.engine.reply(history, c)).rejects.toMatchObject({ code: 'assistant_disabled' });
    }
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each([until, until + 1])('expiry while waiting for quota blocks the send at %s, retaining the reservation', async (time) => {
    const s = setup();
    (s.ledger.reserve as jest.Mock).mockImplementationOnce(async () => { s.setTime(time); return { ok: true, id: 1 }; });
    await expect(s.engine.reply(history, ctx)).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(s.ledger.fail).toHaveBeenCalledWith(1);
    expect(s.ledger.settle).not.toHaveBeenCalled();
    expect(s.transport).not.toHaveBeenCalled();
  });
  it.each(['ASSISTANT_ENGINE_ENABLED', 'ASSISTANT_QA_UNTIL', 'ASSISTANT_QA_SINCE', 'ASSISTANT_QA_USER_ID'])('rechecks changed %s after quota reservation', async (key) => {
    const s = setup();
    (s.ledger.reserve as jest.Mock).mockImplementationOnce(async () => { s.env[key] = key === 'ASSISTANT_ENGINE_ENABLED' ? '0' : '100'; return { ok: true, id: 1 }; });
    await expect(s.engine.reply(history, ctx)).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(s.transport).not.toHaveBeenCalled();
  });
  it('blocks when a previously valid window changes to another valid window while waiting', async () => {
    const s = setup();
    (s.ledger.reserve as jest.Mock).mockImplementationOnce(async () => { s.env.ASSISTANT_QA_UNTIL = String(until - 1); return { ok: true, id: 1 }; });
    await expect(s.engine.reply(history, ctx)).rejects.toMatchObject({ code: 'assistant_disabled' });
    expect(s.ledger.fail).toHaveBeenCalledWith(1);
    expect(s.transport).not.toHaveBeenCalled();
  });
  it('accepts a shorter valid window without extending its end', () => {
    const s = setup({ ...config(), ASSISTANT_QA_UNTIL: String(start + 60_000) });
    expect(s.engine.isEnabled(ctx)).toBe(true);
    s.setTime(start + 60_000);
    expect(s.engine.isEnabled(ctx)).toBe(false);
  });
  it('cannot send if recording a post-expiry failure itself fails', async () => {
    const s = setup();
    (s.ledger.reserve as jest.Mock).mockImplementationOnce(async () => { s.setTime(until); return { ok: true, id: 1 }; });
    (s.ledger.fail as jest.Mock).mockRejectedValue(new Error('local simulated ledger failure'));
    await expect(s.engine.reply(history, ctx)).rejects.toThrow();
    expect(s.transport).not.toHaveBeenCalled();
  });
  it('does not claim to retract an already sent request at expiry', async () => {
    const s = setup(config(), until - 1);
    s.transport.mockImplementationOnce(async () => { s.setTime(until + 1); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: 'שלום' } }], usage: { total_tokens: 10 } }) }; });
    await expect(s.engine.reply(history, ctx)).resolves.toBe('שלום');
    expect(s.transport).toHaveBeenCalledTimes(1);
    expect(s.engine.isEnabled(ctx)).toBe(false);
  });
  it('keeps zero calls a zero cap, and parses safe expiry only', () => {
    expect(readGroqConfig({ ...config(), ASSISTANT_QA_MAX_CALLS: '0' }).maxCalls).toBe(0);
    expect(readGroqConfig(config()).qaUntil).toBe(until);
    expect(readGroqConfig({ ...config(), ASSISTANT_QA_UNTIL: '9007199254740992' }).qaUntil).toBeNull();
  });
});
