import { boxCostAgorot, purchaseLineTotalAgorot, boxCost, consignmentOwed, fromAgorot, lineAmount, roundAgorot, roundToAgorot, toAgorot } from './money';

describe('money', () => {
  it('toAgorot/fromAgorot הופכים שקלים לאגורות שלמות ובחזרה', () => {
    expect(toAgorot(120)).toBe(12000);
    expect(toAgorot(12.5)).toBe(1250);
    expect(toAgorot(-1.5)).toBe(-150);
    expect(fromAgorot(1250)).toBe(12.5);
  });

  it('roundAgorot מעגל חצי הרחק מאפס, כמו ROUND של פוסטגרס', () => {
    expect(roundAgorot(0.5)).toBe(1);
    expect(roundAgorot(-0.5)).toBe(-1);
    expect(roundAgorot(1.5)).toBe(2);
    expect(roundAgorot(-1.5)).toBe(-2);
    expect(roundAgorot(0.4)).toBe(0);
  });

  it('roundToAgorot מעגל שקלים לשתי ספרות', () => {
    expect(roundToAgorot(10.005)).toBe(10.01);
    expect(roundToAgorot(-10.005)).toBe(-10.01);
    expect(roundToAgorot(3)).toBe(3);
  });

  it('lineAmount: דריסת מחיר לארגז גוברת על הכמות כפול מחיר יחידה', () => {
    expect(lineAmount({ quantity: 97, basePrice: 1.03, overrideBoxPrice: 100 })).toBe(100);
  });

  it('lineAmount: בלי דריסת ארגז, כמות כפול מחיר אפקטיבי', () => {
    expect(lineAmount({ quantity: 3, basePrice: 12.5 })).toBe(37.5);
    expect(lineAmount({ quantity: 3, basePrice: 12.5, overridePrice: 10 })).toBe(30);
    expect(lineAmount({ quantity: 2, basePrice: 12.5, overridePrice: 0 })).toBe(0);
    expect(lineAmount({ quantity: 2, basePrice: 12.5, overridePrice: -1.5 })).toBe(-3);
  });

  it('boxCost: מחיר ארגז בקבלה גובר על כמות כפול מחיר יחידה', () => {
    expect(boxCost({ itemCount: 97, unitCost: 1.03, boxPrice: 100 })).toBe(100);
    expect(boxCost({ itemCount: 12, unitCost: 80 })).toBe(960);
    expect(boxCost({ itemCount: 12, unitCost: 12.34 })).toBe(148.08);
    expect(boxCost({ itemCount: 12 })).toBe(0);
  });

  it('consignmentOwed: אחוז מסכום השורה, מעוגל לאגורה חצי הרחק מאפס', () => {
    expect(consignmentOwed(100, 25)).toBe(25);
    expect(consignmentOwed(0.05, 10)).toBe(0.01);
    expect(consignmentOwed(-0.05, 10)).toBe(-0.01);
    expect(consignmentOwed(99.91, 33.33)).toBe(33.3);
    expect(consignmentOwed(37.5, 12.5)).toBe(4.69);
  });
});

describe('purchase line totals (agorot)', () => {
  it('מחיר ארגז מדויק מכסה את כל השורה', () => {
    expect(purchaseLineTotalAgorot({ boxCount: 4, itemCount: 10, unitCost: 3.33, boxPriceCents: 5000 })).toBe(20000);
  });
  it('בלי מחיר ארגז: כמות במארז כפול מחיר יחידה באגורות, כפול מספר ארגזים', () => {
    expect(purchaseLineTotalAgorot({ boxCount: 3, itemCount: 7, unitCost: 1.05 })).toBe(3 * 7 * 105);
  });
  it('boxCostAgorot תאום לעלות ארגז בשקלים', () => {
    expect(boxCostAgorot({ itemCount: 5, unitCost: 12.5 })).toBe(6250);
    expect(boxCostAgorot({ itemCount: 5, unitCost: 12.5, boxPriceCents: 6000 })).toBe(6000);
  });
});
