import { effectivePrice, GoodsType, Season, SPECIES_LABELS, Species } from './domain';
import { validatePurchaseInput } from './schemas';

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
    const a: Season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
    const b: Season = { id: 2, categoryId: 2, year: 2026, name: 'מצות 2026', startDate: Date.parse('2026-02-15T00:00:00Z'), endDate: Date.parse('2026-04-05T00:00:00Z'), active: true };
    expect(a.year).toBe(b.year);
    expect(a.categoryId).not.toBe(b.categoryId);
  });
});

describe('validatePurchaseInput', () => {
  const base = {
    seasonId: 1, supplierId: 1, type: GoodsType.Regular,
    lines: [{ productId: 1, boxCount: 2, itemsPerBox: 12, unitCost: 80 }],
  };
  it('מקבל קבלה רגילה תקינה', () => {
    expect(validatePurchaseInput(base)).toEqual({ ok: true, value: base });
  });
  it('מקבל קונסיגנציה עם אחוז', () => {
    const consignmentLine = { productId: 1, boxCount: 2, itemsPerBox: 12 };
    const r = validatePurchaseInput({ ...base, type: GoodsType.Consignment, consignmentPercent: 25, lines: [consignmentLine] });
    expect(r.ok).toBe(true);
  });
  it('קונסיגנציה בלי אחוז נדחית', () => {
    const consignmentLine = { productId: 1, boxCount: 2, itemsPerBox: 12 };
    expect(validatePurchaseInput({ ...base, type: GoodsType.Consignment, lines: [consignmentLine] }).ok).toBe(false);
  });
  it.each([0, -5, 101, NaN, '25'])('אחוז לא תקין נדחה: %s', (p) => {
    const consignmentLine = { productId: 1, boxCount: 2, itemsPerBox: 12 };
    expect(validatePurchaseInput({ ...base, type: GoodsType.Consignment, consignmentPercent: p, lines: [consignmentLine] }).ok).toBe(false);
  });
  it('אחוז בקנייה רגילה נדחה, ומחיר בקונסיגנציה נדחה', () => {
    expect(validatePurchaseInput({ ...base, consignmentPercent: 10 }).ok).toBe(false);
    expect(validatePurchaseInput({ ...base, type: GoodsType.Consignment, consignmentPercent: 10 }).ok).toBe(false);
  });
  it('בקנייה רגילה חובה מחיר לכל שורה', () => {
    const noCost = { productId: 2, boxCount: 2, itemsPerBox: 12 };
    const r = validatePurchaseInput({ ...base, lines: [base.lines[0], noCost] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toContain('שורה 2: חובה להזין מחיר קנייה ליחידה או לארגז');
  });
  it('מחיר שורה לא תקין נדחה', () => {
    for (const bad of [-1, 1000001, NaN, 'x']) {
      expect(validatePurchaseInput({ ...base, lines: [{ ...base.lines[0], unitCost: bad }] }).ok).toBe(false);
    }
  });
  it('שורות: ריק, כמות 0, שבר, ענק - נדחים', () => {
    expect(validatePurchaseInput({ ...base, lines: [] }).ok).toBe(false);
    for (const bad of [{ boxCount: 0 }, { boxCount: 1.5 }, { itemsPerBox: 0 }, { itemsPerBox: 10001 }, { productId: -1 }]) {
      expect(validatePurchaseInput({ ...base, lines: [{ ...base.lines[0], ...bad }] }).ok).toBe(false);
    }
  });
  it('לא מקבל null, מערך או מחרוזת כגוף', () => {
    for (const bad of [null, [], 'x', 7]) expect(validatePurchaseInput(bad).ok).toBe(false);
  });
  it('שדות עודפים נזרקים (mass assignment)', () => {
    const r = validatePurchaseInput({ ...base, id: 999, isAdmin: true, unitCost: 5 });
    expect(r.ok && Object.keys(r.value).sort()).toEqual(['lines', 'seasonId', 'supplierId', 'type']);
    expect(r.ok && Object.keys(r.value.lines[0]).sort()).toEqual(['boxCount', 'itemsPerBox', 'productId', 'unitCost']);
  });
});
