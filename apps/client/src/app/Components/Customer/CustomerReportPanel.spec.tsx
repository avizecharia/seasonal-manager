import { fireEvent, render, screen } from '@testing-library/react';
import { OrderStatus, SaleMode } from '@seasonal-manager/shared-types';
import { CustomerReportPanel } from './CustomerReportPanel';
import { CustomersPage } from './CustomersPage';

const sale = { id: 1, groupId: '4:on_spot:2025-09-20T10:00:00.000Z', createdAt: Date.parse('2025-09-20T10:00:00.000Z'), customerName: 'דוד', productName: 'לולב', mode: SaleMode.OnSpot, status: OrderStatus.Active, pickedUp: true, quantity: 10, unitPrice: 7, lineTotal: 70 };
const report = { customerId: 4, customerName: 'דוד', seasonName: 'ארבעת המינים 2025', sales: [sale], totalAmount: 70, currentBalance: 30 };
const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };

describe('דו"ח לקוח', () => {
  it('מציג את שם העונה הקודמת, המכירות, הסכום והיתרה הנוכחית', () => {
    render(<CustomerReportPanel report={report} onClose={() => undefined} />);
    expect(screen.getByText(/ארבעת המינים 2025/)).toBeTruthy();
    expect(screen.queryByText(/לולב/)).toBeNull();
    fireEvent.click(screen.getAllByText('דוד')[0]);
    expect(screen.getAllByText(/לולב/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/70/).length).toBeGreaterThan(0);
  });

  it('בלי עונה קודמת מציג הודעה במקום טבלה', () => {
    render(<CustomerReportPanel report={{ ...report, seasonName: undefined, sales: [], totalAmount: 0 }} onClose={() => undefined} />);
    expect(screen.getByText('לא נמצאה עונה מאותה קטגוריה בשנה הקודמת.')).toBeTruthy();
  });

  it('פתיחת הדו"ח מתוך פופאפ הלקוח מציגה את הדו"ח של אותו לקוח לפי העונה הנוכחית', async () => {
    const urls: string[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL) => {
      urls.push(String(url));
      if (String(url).includes('/account')) return new Response(JSON.stringify({ customerId: 4, ordersTotal: 70, paid: 40, balance: 30, pendingChecks: 0, season: { waitingDeliveryTotal: 0, deliveredTotal: 70, total: 70 } }));
      return new Response(JSON.stringify(String(url).includes('last-season') ? report : [{ id: 4, name: 'דוד', balance: 30, pendingChecks: 0 }]));
    }) as unknown as typeof fetch;
    render(<CustomersPage season={season} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'פרטים ועריכה' }))[0]);
    expect(await screen.findByRole('dialog', { name: 'לקוח - דוד' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'דו״ח עונה קודמת' }));
    expect(await screen.findByRole('region', { name: 'דו״ח לקוח' })).toBeTruthy();
    expect(urls).toContain('/api/customers/4/last-season-report?seasonId=1');
  });
});
