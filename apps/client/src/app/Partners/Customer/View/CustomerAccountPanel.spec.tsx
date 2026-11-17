import { render, screen } from '@testing-library/react';
import { formatMoney } from '@seasonal-manager/client-utils';
import { CustomerAccountPanel } from './CustomerAccountPanel';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
const account = (over: Record<string, unknown> = {}) => ({
  customerId: 4, ordersTotal: 1000, paid: 700, balance: 300, pendingChecks: 0,
  season: { waitingDeliveryTotal: 120, deliveredTotal: 80, total: 200 }, ...over,
});
const norm = (text: string) => text.replace(/[\s\u200e\u200f]+/g, ' ').trim();
const money = (amount: number) => (content: string) => norm(content) === norm(formatMoney(amount));
const mockAccount = (body: unknown, status = 200) => {
  globalThis.fetch = vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
};

describe('CustomerAccountPanel', () => {
  it('מציג חשבון כולל ופירוט הזמנות העונה לפי ממתין למסירה ונמסר', async () => {
    mockAccount(account());
    render(<CustomerAccountPanel customerId={4} season={season} />);
    expect(await screen.findByText('חוב הלקוח')).toBeTruthy();
    expect(screen.getByText(money(1000))).toBeTruthy();
    expect(screen.getByText(money(700))).toBeTruthy();
    expect(screen.getByText(money(300))).toBeTruthy();
    expect(screen.getByText('ממתינות למסירה')).toBeTruthy();
    expect(screen.getByText(money(120))).toBeTruthy();
    expect(screen.getByText(money(80))).toBeTruthy();
    expect(screen.getByText(money(200))).toBeTruthy();
    expect(screen.queryByText("צ'קים שטרם נפרעו")).toBeNull();
  });

  it('תשלום עודף מוצג כיתרת זכות וצ׳קים שטרם נפרעו מופיעים בנפרד', async () => {
    mockAccount(account({ paid: 1250, balance: -250, pendingChecks: 90 }));
    render(<CustomerAccountPanel customerId={4} season={season} />);
    expect(await screen.findByText('יתרת זכות ללקוח')).toBeTruthy();
    expect(screen.getByText(money(250))).toBeTruthy();
    expect(screen.getByText("צ'קים שטרם נפרעו")).toBeTruthy();
    expect(screen.getByText(money(90))).toBeTruthy();
  });

  it('שגיאת טעינה מציגה הודעה וכפתור נסה שוב', async () => {
    mockAccount({ message: 'x' }, 500);
    render(<CustomerAccountPanel customerId={4} season={season} />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'נסה שוב' })).toBeTruthy();
  });

  it('404 מדווח onGone לאימות מחיקה ועדיין מציג נסה שוב עד שהאימות מסתיים', async () => {
    mockAccount({ message: 'x' }, 404);
    const onGone = vi.fn();
    render(<CustomerAccountPanel customerId={4} season={season} onGone={onGone} />);
    await vi.waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'נסה שוב' })).toBeTruthy();
  });
});
