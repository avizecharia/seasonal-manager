import { toSeasonSummary } from '../Summary/Helpers/Summary.helpers';

describe('toSeasonSummary', () => {
  it('רווח הוא הכנסות פחות עלות סחורה, חוב קונסיגנציה והוצאות, מעוגל לאגורות', () => {
    expect(toSeasonSummary(1, { revenue: 1000.12, goodsCost: 300, consignmentOwed: 140, expenses: 60.1, spoilageLoss: 40 })).toMatchObject({ seasonId: 1, expenses: 60.1, profit: 500.02, spoilageLoss: 40 });
  });

  it('רווח שלילי נשמר שלילי', () => {
    expect(toSeasonSummary(1, { revenue: 100, goodsCost: 0, consignmentOwed: 0, expenses: 250, spoilageLoss: 0 }).profit).toBe(-150);
  });
});
