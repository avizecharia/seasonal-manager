import { render, screen } from '@testing-library/react';
import { SummaryPage } from './SummaryPage';

const season = { id: 1, name: 'ארבעת המינים 2026' } as never;

describe('SummaryPage', () => {
  it('מציג הכנסות, עלויות, חוב לספקים, הוצאות ורווח כולל', async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ seasonId: 1, revenue: 1000, goodsCost: 300, consignmentOwed: 140, expenses: 60, profit: 500, spoilageLoss: 0 }))) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    expect(await screen.findByText('רווח כולל')).toBeTruthy();
    for (const label of ['הכנסות ממכירות', 'חוב לספקים (קונסיגנציה)', 'הוצאות סחורה (רכישות רגילות, כולל מה שלא נמכר)', 'הוצאות שוטפות', 'סה"כ הוצאות']) expect(screen.getByText(label)).toBeTruthy();
  });

  it('שגיאת טעינה מוצגת', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    expect(await screen.findByText('שגיאה בטעינת הסיכום')).toBeTruthy();
  });
});

