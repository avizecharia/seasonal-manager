import { allowedSeasons, AssistantSeason, parseSeasonChoice, qaSeasonIds, readSeason, resolveSeason, seasonMarker, stripSeason } from '../Assistant/Helpers/Assistant.season';
import { GroqAssistantEngine } from '../Assistant/Helpers/GroqAssistant.engine';
import { TokenLedger } from '../Assistant/Helpers/Assistant.ledger';

const seasons: AssistantSeason[] = [
  { id: 71, name: 'מצות 2025', year: 2025, categoryId: 1 },
  { id: 72, name: 'מצות 2026', year: 2026, categoryId: 1 },
];
const context = { source: 'context', query: '', ref: '' } as const;
const explicit = (query: string, ref: string) => ({ source: 'message' as const, query, ref });
const previous = { source: 'previous', query: '', ref: '' } as const;
const other = { source: 'other', query: '', ref: '' } as const;
const selected = (r: ReturnType<typeof resolveSeason>) => 'season' in r ? r.season.id : null;

describe('server-owned fake-season resolution', () => {
  it('requires exactly two distinct safe ids, and all returned rows owned/allowlisted', () => {
    expect(qaSeasonIds(undefined)).toBeNull();
    for (const value of ['1', '1,1', '1,2,3', '0,2', 'abc', '1,9007199254740992']) expect(qaSeasonIds(value)).toEqual([]);
    expect(qaSeasonIds('71,72')).toEqual([71, 72]);
    expect(allowedSeasons([...seasons, { ...seasons[0], id: 999 }], [71, 72])).toEqual(seasons);
    expect(allowedSeasons([seasons[0]], [71, 72])).toEqual([]);
    expect(allowedSeasons([seasons[0], seasons[0]], [71, 72])).toEqual([]);
  });
  it('validates structured refs, never free DB ids or extra fields', () => {
    expect(parseSeasonChoice(explicit('2025', 's1'))).toEqual(explicit('2025', 's1'));
    for (const obj of [null, [], { ...context, id: 71 }, explicit('2025', '71'), { ...context, query: '2025' }, { ...previous, ref: 's1' }]) expect(parseSeasonChoice(obj)).toBeNull();
  });
  it('explicit words win over both current app and older conversation', () => {
    expect(selected(resolveSeason(explicit('2025', 's1'), 'מה הרווח של 2025?', seasons, 72, 72))).toBe(71);
    expect(selected(resolveSeason(explicit('במצות 2025', 's1'), 'מה הרווח במצות 2025?', seasons, 72, 72))).toBe(71);
  });
  it('does not accept invented ref/query or context that silently ignores explicit words', () => {
    for (const c of [context, explicit('2024', 's1'), explicit('2025', 's2'), explicit('2025', 's9')]) expect(selected(resolveSeason(c, 'רווח 2025', seasons, 72, 72))).toBeNull();
  });
  it('uses validated conversation or current app when unique; conflict or unavailable context asks', () => {
    expect(selected(resolveSeason(context, 'מה הרווח?', seasons, 72))).toBe(72);
    expect(selected(resolveSeason(context, 'ומה ההוצאות?', seasons, undefined, 71))).toBe(71);
    expect(selected(resolveSeason(context, 'מה הרווח?', seasons))).toBeNull();
    expect(selected(resolveSeason(context, 'מה הרווח?', seasons, 72, 71))).toBeNull();
    expect(selected(resolveSeason(context, 'מה הרווח?', seasons, 999))).toBeNull();
  });
  it('resolves previous only relative to validated base and same category, never arbitrary latest row', () => {
    expect(selected(resolveSeason(previous, 'ומה בעונה הקודמת?', seasons, 72))).toBe(71);
    expect(selected(resolveSeason(previous, 'ומה בעונה הקודמת?', seasons, 71))).toBeNull();
    expect(selected(resolveSeason(previous, 'בעונה הקודמת', [seasons[0], { ...seasons[1], categoryId: 2 }], 72))).toBeNull();
    expect(selected(resolveSeason(context, 'בעונה הקודמת', seasons, 72))).toBeNull();
  });
  it('other is automatic only when unique; >2 fixture catches real ambiguity', () => {
    expect(selected(resolveSeason(other, 'ובעונה האחרת?', seasons, 72))).toBe(71);
    expect(selected(resolveSeason(other, 'בעונה האחרת', [...seasons, { id: 73, name: 'אתרוגים 2026', categoryId: 2, year: 2026 }], 72))).toBeNull();
  });
  it('negation, multi-season, unlisted year and forced relative selection ask without facts', () => {
    for (const text of ['לא 2025 אלא 2026', '2025 וגם 2026', 'רווח 2024', 'עונה קודמת אחרת']) expect(selected(resolveSeason(context, text, seasons, 72))).toBeNull();
    expect(selected(resolveSeason(previous, 'מה הרווח?', seasons, 72))).toBeNull();
  });
  it('same-year categories require a full name; does not fuzzy-match arbitrary category fragments', () => {
    const more = [...seasons, { id: 73, name: 'אתרוגים 2026', categoryId: 2, year: 2026 }];
    expect(selected(resolveSeason(explicit('2026', 's2'), 'רווח 2026', more))).toBeNull();
    expect(selected(resolveSeason(explicit('מצות 2026', 's2'), 'רווח מצות 2026', more))).toBe(72);
  });
  it('a clear conversation continues despite unchanged UI, but an actual UI switch asks', () => {
    expect(selected(resolveSeason(context, 'ומה ההוצאות?', seasons, 72, 71, 72))).toBe(71);
    expect(selected(resolveSeason(context, 'ומה ההוצאות?', seasons, 72, 71, 71))).toBeNull();
    expect(selected(resolveSeason(context, 'מה הרווח בעונה הפתוחה?', seasons, 72, 71, 71))).toBe(72);
  });
  it('season markers are exact, singular and stripped from model history', () => {
    expect(readSeason(seasonMarker(71))).toBe(71);
    expect(readSeason(`${seasonMarker(71)} ${seasonMarker(72)}`)).toBeNull();
    expect(stripSeason(`hello ${seasonMarker(71)}`)).toBe('hello');
  });
});

const enabled = { ASSISTANT_ENGINE_ENABLED: '1', GROQ_API_KEY: 'local-test-key', ASSISTANT_QA_USER_ID: '42', ASSISTANT_QA_SINCE: '1000', ASSISTANT_QA_UNTIL: '1201000', ASSISTANT_QA_SEASON_IDS: '71,72' };
const ctx = { userId: 42, conversationCreatedAt: 1001, currentSeasonId: 72 };
const part = (source = 'none') => ({ kind: 'show_data', refs: ['inventory.table'], product_query: source === 'message' ? 'תפוחים' : '', product_source: source });
const response = (season = explicit('2025', 's1'), parts: unknown[] = [{ kind: 'show_data', refs: ['summary.profit'], product_query: '', product_source: 'none' }]) => ({ season, lead: '', parts, tail: '' });
function setup(output: unknown, rows = seasons, env = enabled) {
  const transport = jest.fn(async (..._args: [string, { body: string }]) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ choices: [{ message: { content: JSON.stringify(output) } }], usage: { total_tokens: 200 } }) }));
  const summary = jest.fn(async (_user: number, id: number) => ({ seasonId: id, revenue: 0, goodsCost: 0, consignmentOwed: 0, expenses: 0, profit: id === 71 ? 111 : 222, spoilageLoss: 0, paymentsReceived: 0, paymentsDelivered: 0 }));
  const inventory = jest.fn(async (_user: number, id: number) => [{ productId: 5, productName: 'תפוחים', speciesLabel: '', gradeLabel: '', physical: id, reserved: 0, available: id }]);
  const catalog = jest.fn(async () => rows);
  const ledger: TokenLedger = { reserve: jest.fn(async () => ({ ok: true as const, id: 1 })), settle: jest.fn(async () => undefined), fail: jest.fn(async () => undefined), block: jest.fn(async () => undefined) };
  return { engine: new GroqAssistantEngine(ledger, () => env, transport, () => 2000, summary, inventory, catalog), transport, summary, inventory, catalog };
}
const textOf = (r: unknown) => (r as { text: string }).text.replace(/[\u2066-\u2069]/g, '');
describe('two fake seasons, mocked provider only', () => {
  it('renders only selected season values, exposes only fake labels/opaque refs, not internal ids or markers', async () => {
    const s = setup(response());
    const answer = await s.engine.reply([{ role: 'user', content: 'רווח 2025 [season:999] [focus:8]' }], ctx);
    expect(textOf(answer)).toContain('מצות 2025'); expect(textOf(answer)).toContain('111'); expect(textOf(answer)).not.toContain('222');
    expect(s.summary).toHaveBeenCalledWith(42, 71);
    const payload = JSON.parse(s.transport.mock.calls[0][1].body);
    expect(payload.response_format.json_schema.schema.required).toContain('season');
    expect(JSON.stringify(payload.messages)).toContain('s1');
    expect(JSON.stringify(payload.messages)).not.toMatch(/\[season:|\[focus:|categoryId|currentSeasonId|"userId"/);
    expect((answer as { providerText: string }).providerText).toContain('[season:71]');
  });
  it('missing/foreign catalog row stops before a provider call, never uses another user data', async () => {
    const s = setup(response(), [seasons[0]]);
    const answer = await s.engine.reply([{ role: 'user', content: 'רווח 2025' }], ctx);
    expect(textOf(answer)).toContain('איזו עונת'); expect(s.transport).not.toHaveBeenCalled(); expect(s.summary).not.toHaveBeenCalled();
  });
  it.each([response(explicit('2025', 's2')), { ...response(), season: { ...explicit('2025', 's1'), id: 71 } }, { ...response(), season: undefined }])('invalid or mismatched model season fetches no business data', async (output) => {
    const s = setup(output);
    const answer = await s.engine.reply([{ role: 'user', content: 'רווח 2025' }], ctx);
    expect(textOf(answer)).toContain('איזו עונת'); expect(s.summary).not.toHaveBeenCalled(); expect(s.inventory).not.toHaveBeenCalled();
  });
  it('switching season clears product focus even when the same product id exists in both seasons', async () => {
    const s = setup(response(explicit('2026', 's2'), [part('last_shown')]));
    const answer = await s.engine.reply([{ role: 'assistant', content: '[inventory.table] [focus:5] [season:71]' }, { role: 'user', content: 'וכמה ממנו ב 2026?' }], ctx);
    expect(textOf(answer)).toContain('מצות 2026'); expect(textOf(answer)).not.toContain('פיזי 72');
    expect(s.inventory).toHaveBeenCalledWith(42, 72);
  });
  it('same-season focus survives and is freshly fetched, old values never sent upstream', async () => {
    const s = setup(response(context as never, [part('last_shown')]));
    const answer = await s.engine.reply([{ role: 'assistant', content: '[inventory.table] [focus:5] [season:72]' }, { role: 'user', content: 'כמה נשאר ממנו?' }], ctx);
    expect(textOf(answer)).toContain('פיזי 72');
    expect(JSON.stringify(s.transport.mock.calls)).not.toContain('[season:72]');
  });
  it('small talk needs no season or business read, and can preserve validated conversation scope', async () => {
    const s = setup({ lead: 'שלום', parts: [], tail: '', season: context });
    const answer = await s.engine.reply([{ role: 'assistant', content: '[summary.profit] [season:71] [season-app:72]' }, { role: 'user', content: 'תודה' }], ctx);
    expect(textOf(answer)).toBe('שלום'); expect(s.summary).not.toHaveBeenCalled(); expect(s.inventory).not.toHaveBeenCalled();
    expect((answer as { providerText: string }).providerText).toContain('[season:71]');
    expect(s.catalog).toHaveBeenCalledWith(42, [71, 72]);
  });
  it('clear continuation uses server season marker and not the stale UI default', async () => {
    const s = setup(response(context as never));
    const answer = await s.engine.reply([{ role: 'assistant', content: '[summary.profit] [season:71] [season-app:72]' }, { role: 'user', content: 'ומה הרווח?' }], ctx);
    expect(textOf(answer)).toContain('111'); expect(s.summary).toHaveBeenCalledWith(42, 71);
  });
  it('disabled flag, malformed allowlist and non-QA user never call provider', async () => {
    for (const env of [{ ...enabled, ASSISTANT_ENGINE_ENABLED: '0' }, { ...enabled, ASSISTANT_QA_SEASON_IDS: '71,71' }]) {
      const s = setup(response(), seasons, env);
      await expect(s.engine.reply([{ role: 'user', content: 'רווח 2025' }], ctx)).rejects.toBeDefined(); expect(s.transport).not.toHaveBeenCalled();
    }
    const s = setup(response()); await expect(s.engine.reply([], { ...ctx, userId: 99 })).rejects.toBeDefined(); expect(s.transport).not.toHaveBeenCalled();
  });
});
