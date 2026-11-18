import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomersPage } from './CustomersPage';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
const customers = [{ id: 4, name: 'לקוח בדיקה', phone: null, email: null, type: null, balance: 500, pendingChecks: 0 }];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST' ? post(JSON.parse(String(init.body))) : new Response(JSON.stringify(customers))) as unknown as typeof fetch;
}

describe('CustomersPage', () => {
  it('טופס לקוח חדש סגור כברירת מחדל, נפתח בלחיצה על כפתור ושולח לקוח חדש', async () => {
    let sent: unknown;
    mockFetch((b) => { sent = b; return new Response(JSON.stringify({ id: 5 }), { status: 201 }); });
    render(<CustomersPage season={season} />);
    expect((await screen.findAllByText('לקוח בדיקה')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('הוסף לקוח')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ לקוח חדש' }));
    expect(screen.getByRole('dialog', { name: 'לקוח חדש' })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('שם'), { target: { value: 'דוד' } });
    fireEvent.click(screen.getByText('הוסף לקוח'));
    await waitFor(() => expect(sent).toMatchObject({ name: 'דוד' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('הלקוח נשמר בהצלחה');
  });

  it('כרטיס הלקוח ברשימה לא מציג סכומים', async () => {
    mockFetch(() => new Response('{}'));
    render(<CustomersPage season={season} />);
    expect((await screen.findAllByText('לקוח בדיקה')).length).toBeGreaterThan(0);
    expect(screen.queryByText('יתרה')).toBeNull();
    expect(screen.queryByText("צ'קים שטרם נפרעו")).toBeNull();
    expect(screen.queryByText(/500/)).toBeNull();
  });
});
