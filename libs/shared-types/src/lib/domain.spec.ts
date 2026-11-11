import { effectivePrice, GoodsType, Season, SPECIES_LABELS, Species } from './domain';
import { validateGoodsReceiptInput } from './schemas';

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

describe('validateGoodsReceiptInput', () => {
  const base = {
    seasonId: 1, supplierId: 1, type: GoodsType.Regular, unitCost: 80, receivedAt: '2026-09-10',
    lines: [{ productId: 1, boxCount: 2, itemsPerBox: 12 }],
  };
  it('מקבל קבלה רגילה תקינה', () => {
    expect(validateGoodsReceiptInput(base)).toEqual({ ok: true, value: base });
  });
  it('מקבל קונסיגנציה עם אחוז', () => {
    const { unitCost: _u, ...rest } = base;
    const r = validateGoodsReceiptInput({ ...rest, type: GoodsType.Consignment, consignmentPercent: 25 });
    expect(r.ok).toBe(true);
  });
  it('קונסיגנציה בלי אחוז נדחית', () => {
    const { unitCost: _u, ...rest } = base;
    expect(validateGoodsReceiptInput({ ...rest, type: GoodsType.Consignment }).ok).toBe(false);
  });
  it.each([0, -5, 101, NaN, '25'])('אחוז לא תקין נדחה: %s', (p) => {
    const { unitCost: _u, ...rest } = base;
    expect(validateGoodsReceiptInput({ ...rest, type: GoodsType.Consignment, consignmentPercent: p }).ok).toBe(false);
  });
  it('אחוז בקנייה רגילה נדחה, ומחיר בקונסיגנציה נדחה', () => {
    expect(validateGoodsReceiptInput({ ...base, consignmentPercent: 10 }).ok).toBe(false);
    expect(validateGoodsReceiptInput({ ...base, type: GoodsType.Consignment, consignmentPercent: 10 }).ok).toBe(false);
  });
  it.each(['2026-02-30', '10/09/2026', '', 5])('תאריך לא תקין נדחה: %s', (d) => {
    expect(validateGoodsReceiptInput({ ...base, receivedAt: d }).ok).toBe(false);
  });
  it('שורות: ריק, כמות 0, שבר, ענק - נדחים', () => {
    expect(validateGoodsReceiptInput({ ...base, lines: [] }).ok).toBe(false);
    for (const bad of [{ boxCount: 0 }, { boxCount: 1.5 }, { itemsPerBox: 0 }, { itemsPerBox: 10001 }, { productId: -1 }]) {
      expect(validateGoodsReceiptInput({ ...base, lines: [{ ...base.lines[0], ...bad }] }).ok).toBe(false);
    }
  });
  it('לא מקבל null, מערך או מחרוזת כגוף', () => {
    for (const bad of [null, [], 'x', 7]) expect(validateGoodsReceiptInput(bad).ok).toBe(false);
  });
  it('שדות עודפים נזרקים (mass assignment)', () => {
    const r = validateGoodsReceiptInput({ ...base, id: 999, isAdmin: true });
    expect(r.ok && Object.keys(r.value).sort()).toEqual(['lines', 'receivedAt', 'seasonId', 'supplierId', 'type', 'unitCost']);
  });
});
