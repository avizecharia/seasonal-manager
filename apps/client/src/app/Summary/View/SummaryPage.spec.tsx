import { fireEvent, render, screen } from '@testing-library/react';
import { SummaryPage } from './SummaryPage';

const season = { id: 1, name: 'ארבעת המינים 2026' } as never;

const emptyBreakdown = { sales: [], goods: [], spoilage: [], expenses: [] };

describe('SummaryPage', () => {
  it('מציג הכנסות, עלויות, חוב לספקים, הוצאות ורווח כולל', async () => {
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(String(url).includes('breakdown') ? emptyBreakdown : { seasonId: 1, revenue: 1000, goodsCost: 300, consignmentOwed: 140, expenses: 60, profit: 500, spoilageLoss: 0 }))) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    expect(await screen.findByText('רווח כולל')).toBeTruthy();
    for (const label of ['הכנסות ממכירות', 'חוב לספקים (קונסיגנציה)', 'הוצאות סחורה (רכישות רגילות, כולל מה שלא נמכר)', 'הוצאות שוטפות', 'סה"כ הוצאות']) expect(screen.getByText(label)).toBeTruthy();
  });

  it('לחיצה על כרטיס פותחת פופאפ עם הרשומות שמרכיבות את הסכום', async () => {
    const breakdown = {
      sales: [{ id: 1, date: '2026-09-02', customerName: 'לקוח א', productName: 'אתרוג', supplierName: 'ספק', quantity: 10, unitPrice: 100, amount: 1000, consignmentPercent: null, owedAmount: 0 }],
      goods: [], spoilage: [], expenses: [],
    };
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(String(url).includes('breakdown') ? breakdown : { seasonId: 1, revenue: 1000, goodsCost: 0, consignmentOwed: 0, expenses: 0, profit: 1000, spoilageLoss: 0 }))) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    fireEvent.click(await screen.findByText('הכנסות ממכירות'));
    expect(await screen.findByRole('dialog', { name: 'הכנסות ממכירות' })).toBeTruthy();
    expect(await screen.findByText('לקוח א - אתרוג')).toBeTruthy();
  });

  it('כרטיס בלי רשומות מציג הסבר ריק בפופאפ', async () => {
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(String(url).includes('breakdown') ? emptyBreakdown : { seasonId: 1, revenue: 0, goodsCost: 0, consignmentOwed: 0, expenses: 0, profit: 0, spoilageLoss: 0 }))) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    fireEvent.click(await screen.findByText('הוצאות שוטפות'));
    expect(await screen.findByText('אין הוצאות שוטפות בעונה הזו')).toBeTruthy();
  });

  it('שגיאת טעינה מוצגת', async () => {
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    render(<SummaryPage season={season} />);
    expect(await screen.findByText('שגיאה בטעינת הסיכום')).toBeTruthy();
  });
});


