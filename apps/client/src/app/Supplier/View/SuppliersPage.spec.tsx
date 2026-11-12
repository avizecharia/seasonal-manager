import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SuppliersPage } from './SuppliersPage';

const settlements = [
  { supplierId: 2, supplierName: 'מטעי הגליל', soldAmount: 2000, owedAmount: 500, paidAmount: 100, balance: 400, profit: 1500 },
];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST' ? post(JSON.parse(String(init.body))) : new Response(JSON.stringify(settlements))) as unknown as typeof fetch;
}

describe('SuppliersPage', () => {
  it('מציג חוב, יתרה ורווח לכל ספק', async () => {
    mockFetch(() => new Response('{}'));
    render(<SuppliersPage />);
    expect((await screen.findAllByText('מטעי הגליל')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/400/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1,500/).length).toBeGreaterThan(0);
  });

  it('תשלום בלי ספק נדחה בלקוח', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<SuppliersPage />);
    fireEvent.click(await screen.findByText('שמור תשלום לספק'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('תשלום תקין נשלח עם הספק שנבחר', async () => {
    let sent: unknown;
    mockFetch((b) => { sent = b; return new Response(JSON.stringify({ id: 1 }), { status: 201 }); });
    render(<SuppliersPage />);
    fireEvent.focus(await screen.findByLabelText('ספק'));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'מטעי הגליל' }));
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('תאריך תשלום'), { target: { value: '2026-11-12' } });
    fireEvent.click(screen.getByText('שמור תשלום לספק'));
    await waitFor(() => expect(sent).toEqual({ supplierId: 2, amount: 250, paidAt: '2026-11-12' }));
  });
});
