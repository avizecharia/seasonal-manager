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

  it('אין כפתור תשלום לספק בטאב הספקים - התשלום נעשה במסך התשלומים', async () => {
    mockFetch(() => new Response('{}'));
    render(<SuppliersPage />);
    await screen.findAllByText('מטעי הגליל');
    expect(screen.queryByRole('button', { name: /תשלום לספק/ })).toBeNull();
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
});
