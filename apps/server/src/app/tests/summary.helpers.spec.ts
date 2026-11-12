import { toSeasonSummary } from '../Summary/Helpers/Summary.helpers';

describe('toSeasonSummary', () => {
  it('רווח הוא הכנסות פחות עלות סחורה, חוב קונסיגנציה והוצאות, מעוגל לאגורות', () => {
    expect(toSeasonSummary(1, { revenue: 1000.12, goodsCost: 300, consignmentOwed: 140, expenses: 60.1 })).toMatchObject({ seasonId: 1, expenses: 60.1, profit: 500.02 });
  });

  it('רווח שלילי נשמר שלילי', () => {
    expect(toSeasonSummary(1, { revenue: 100, goodsCost: 0, consignmentOwed: 0, expenses: 250 }).profit).toBe(-150);
  });
});
