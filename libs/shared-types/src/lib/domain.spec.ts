import { effectivePrice, Season, SPECIES_LABELS, Species } from './domain';

describe('domain', () => {
  it('משתמש במחיר בסיס כשאין דריסה', () => {
    expect(effectivePrice(30)).toBe(30);
  });
  it('דריסת מחיר גוברת על מחיר הבסיס, גם כשהיא 0', () => {
    expect(effectivePrice(30, 25)).toBe(25);
    expect(effectivePrice(30, 0)).toBe(0);
  });
  it('לכל מין יש תווית בעברית', () => {
    expect(SPECIES_LABELS[Species.Etrog]).toBe('אתרוג');
  });
});

describe('עונות', () => {
  it('עונה שייכת לקטגוריה ולשנה', () => {
    const a: Season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: '2026-09-01', endDate: '2026-10-10', active: true };
    const b: Season = { id: 2, categoryId: 2, year: 2026, name: 'מצות 2026', startDate: '2026-02-15', endDate: '2026-04-05', active: true };
    expect(a.year).toBe(b.year);
    expect(a.categoryId).not.toBe(b.categoryId);
  });
});
