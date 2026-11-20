import { allowedSeasons, AssistantSeason, parseSeasonChoice, qaSeasonIds, readSeason, resolveSeason, seasonMarker, stripSeason } from '../Assistant/Helpers/Assistant.season';

const seasons: AssistantSeason[] = [
  { id: 71, name: 'מצות 2025', year: 2025, categoryId: 1, startDate: Date.parse('2024-09-01T00:00:00Z'), endDate: Date.parse('2025-04-30T00:00:00Z') },
  { id: 72, name: 'מצות 2026', year: 2026, categoryId: 1, startDate: Date.parse('2025-09-01T00:00:00Z'), endDate: Date.parse('2026-04-30T00:00:00Z') },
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
    expect(selected(resolveSeason(other, 'בעונה האחרת', [...seasons, { id: 73, name: 'אתרוגים 2026', categoryId: 2, year: 2026, startDate: Date.parse('2025-09-01T00:00:00Z'), endDate: Date.parse('2026-04-30T00:00:00Z') }], 72))).toBeNull();
  });
  it('negation, multi-season, unlisted year and forced relative selection ask without facts', () => {
    for (const text of ['לא 2025 אלא 2026', '2025 וגם 2026', 'רווח 2024', 'עונה קודמת אחרת']) expect(selected(resolveSeason(context, text, seasons, 72))).toBeNull();
    expect(selected(resolveSeason(previous, 'מה הרווח?', seasons, 72))).toBeNull();
  });
  it('same-year categories require a full name; does not fuzzy-match arbitrary category fragments', () => {
    const more = [...seasons, { id: 73, name: 'אתרוגים 2026', categoryId: 2, year: 2026, startDate: Date.parse('2025-09-01T00:00:00Z'), endDate: Date.parse('2026-04-30T00:00:00Z') }];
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
