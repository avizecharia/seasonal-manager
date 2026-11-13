import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SuppliersPage } from './SuppliersPage';

const settlements = [
  { supplierId: 2, supplierName: 'מטעי הגליל', soldAmount: 2000, owedAmount: 500, paidAmount: 100, balance: 400, profit: 1500 },
];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST' ? post(JSON.parse(String(init.body))) : new Response(JSON.stringify(settlements))) as unknown as typeof fetch;
}

async function openPaymentModal() {
  fireEvent.click(await screen.findByRole('button', { name: '+ תשלום לספק' }));
  await screen.findByRole('dialog', { name: 'תשלום לספק' });
}

describe('SuppliersPage', () => {
  it('מציג חוב, יתרה ורווח לכל ספק', async () => {
    mockFetch(() => new Response('{}'));
    render(<SuppliersPage />);
    expect((await screen.findAllByText('מטעי הגליל')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/400/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1,500/).length).toBeGreaterThan(0);
  });

  it('טופס התשלום לספק סגור כברירת מחדל ונפתח בלחיצה על כפתור', async () => {
    mockFetch(() => new Response('{}'));
    render(<SuppliersPage />);
    await screen.findAllByText('מטעי הגליל');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('שמור תשלום לספק')).toBeNull();
    await openPaymentModal();
    expect(screen.getByText('שמור תשלום לספק')).toBeTruthy();
  });

  it('תשלום בלי ספק נדחה בלקוח', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<SuppliersPage />);
    await openPaymentModal();
    fireEvent.click(await screen.findByText('שמור תשלום לספק'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('ספק חדש נוצר במודאל, נשלח עם שם וטלפון ומציג חיווי שמירה', async () => {
    let sent: unknown;
    mockFetch((b) => { sent = b; return new Response(JSON.stringify({ id: 9 }), { status: 201 }); });
    render(<SuppliersPage />);
    await screen.findAllByText('מטעי הגליל');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '+ ספק חדש' }));
    expect(screen.getByRole('dialog', { name: 'ספק חדש' })).toBeTruthy();
    fireEvent.change(await screen.findByLabelText('שם'), { target: { value: 'ספק חדש' } });
    fireEvent.change(screen.getByLabelText(/טלפון/), { target: { value: '050-1234567' } });
    fireEvent.click(screen.getByText('הוסף ספק'));
    await waitFor(() => expect(sent).toEqual({ name: 'ספק חדש', phone: '050-1234567' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('הספק נשמר בהצלחה');
  });

  it('שם קצר מדי נדחה בלקוח', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<SuppliersPage />);
    fireEvent.click(await screen.findByRole('button', { name: '+ ספק חדש' }));
    fireEvent.change(await screen.findByLabelText('שם'), { target: { value: 'x' } });
    fireEvent.click(screen.getByText('הוסף ספק'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('תשלום תקין נשלח עם הספק שנבחר', async () => {
    let sent: unknown;
    mockFetch((b) => { sent = b; return new Response(JSON.stringify({ id: 1 }), { status: 201 }); });
    render(<SuppliersPage />);
    await openPaymentModal();
    fireEvent.focus(await screen.findByLabelText('ספק'));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'מטעי הגליל' }));
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '250' } });
    fireEvent.change(screen.getByLabelText('תאריך תשלום'), { target: { value: '2026-11-12' } });
    fireEvent.click(screen.getByText('שמור תשלום לספק'));
    await waitFor(() => expect(sent).toEqual({ supplierId: 2, amount: 250, paidAt: '2026-11-12' }));
  });
});
