import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PaymentsPage } from './PaymentsPage';

const customers = [{ id: 4, name: 'לקוח בדיקה', balance: 500, pendingChecks: 0 }];
const existing = [
  { id: 1, customerId: 4, customerName: 'לקוח בדיקה', direction: 'from_customer', partyName: 'לקוח בדיקה', method: 'check', amount: 200, paidAt: Date.parse('2026-11-01T00:00:00Z'), dueDate: Date.parse('2099-01-01T00:00:00Z'), pending: true, dueReached: false },
  { id: 2, customerId: 4, customerName: 'לקוח בדיקה', direction: 'from_customer', partyName: 'לקוח בדיקה', method: 'cash', amount: 50, paidAt: Date.parse('2026-11-02T00:00:00Z'), pending: false, dueReached: false },
];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') return post(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(String(url).includes('seasons') ? [{ id: 1, name: 'בדיקה', year: 2026 }] : String(url).includes('customers') ? customers : existing));
  }) as unknown as typeof fetch;
}

async function openForm() {
  fireEvent.click(await screen.findByRole('button', { name: '+ תשלום חדש' }));
  await screen.findByRole('dialog', { name: 'תשלום חדש' });
}

async function pickSeason() {
  fireEvent.focus(await screen.findByLabelText('העונה שעבורה משלמים'));
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'בדיקה (2026)' }));
}

async function pickCustomer() {
  await pickSeason();
  fireEvent.focus(await screen.findByLabelText('לקוח'));
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'לקוח בדיקה' }));
}

async function pickMethod(label: string) {
  const input = await screen.findByLabelText('אמצעי תשלום');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: label } });
  fireEvent.mouseDown(await within(screen.getByRole('dialog')).findByRole('option', { name: label }));
}

describe('PaymentsPage', () => {
  it('מציג הנחיה להוספת לקוח כשאין לקוחות', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200 })));
    render(<MemoryRouter><PaymentsPage /></MemoryRouter>);
    await openForm();
    expect(await screen.findByText(/עוד אין לקוחות/)).toBeTruthy();
    expect(screen.getByText('הוסף לקוח ראשון')).toBeTruthy();
  });

  it('טופס התשלום סגור כברירת מחדל ונפתח בלחיצה על כפתור', async () => {
    mockFetch(() => new Response('{}'));
    render(<PaymentsPage />);
    await screen.findAllByText('מזומן');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('שמור תשלום')).toBeNull();
    await openForm();
    expect(screen.getByText('שמור תשלום')).toBeTruthy();
  });

  it('מציג צ׳ק דחוי שטרם נפרע ותשלום רגיל', async () => {
    mockFetch(() => new Response('{}'));
    render(<PaymentsPage />);
    expect((await screen.findAllByText(/צ'ק דחוי - פירעון/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText('מזומן').length).toBeGreaterThan(0);
  });

  it('כפתור סמן כנפרע שולח בקשת פירעון רק לצ׳ק ממתין', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      return new Response(url.includes('/payments') && !init?.method ? JSON.stringify(existing) : url.includes('customers') ? JSON.stringify(customers) : '[]', { status: 200 });
    }));
    render(<PaymentsPage />);
    const buttons = await screen.findAllByText('סמן כנפרע');
    expect(buttons.length).toBeGreaterThan(0);
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(calls).toContain('PATCH /api/payments/1/redeem'));
  });

  it('תשלום בלי לקוח או בלי סכום נדחה בלקוח ולא נשלח', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<PaymentsPage />);
    await openForm();
    fireEvent.click(await screen.findByText('שמור תשלום'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('צ׳ק דחוי נשלח עם תאריך פירעון, ובלי תיבת הצ׳ק לא נשלח תאריך פירעון', async () => {
    const sent: unknown[] = [];
    mockFetch((b) => { sent.push(b); return new Response(JSON.stringify(existing[0]), { status: 201 }); });
    render(<PaymentsPage />);
    await openForm();
    await pickCustomer();
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '300' } });
    fireEvent.change(screen.getByLabelText('תאריך קבלה'), { target: { value: '2026-11-11' } });
    fireEvent.click(screen.getByText('שמור תשלום'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ seasonId: 1, customerId: 4, method: 'cash', amount: 300, paidAt: Date.parse('2026-11-11T00:00:00Z') });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openForm();
    await pickCustomer();
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '120' } });
    await pickMethod("צ'ק");
    fireEvent.click(screen.getByLabelText(/צ'ק דחוי \(עם/));
    fireEvent.change(screen.getByLabelText('תאריך פירעון'), { target: { value: '2026-12-31' } });
    fireEvent.click(screen.getByText('שמור תשלום'));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toMatchObject({ customerId: 4, method: 'check', amount: 120, dueDate: Date.parse('2026-12-31T00:00:00Z') });
  });

  it('תיבת הצ׳ק דחוי מוצגת רק באמצעי צ׳ק, והעברה בנקאית נשלחת בלי תאריך פירעון', async () => {
    const sent: unknown[] = [];
    mockFetch((b) => { sent.push(b); return new Response(JSON.stringify(existing[1]), { status: 201 }); });
    render(<PaymentsPage />);
    await openForm();
    await pickCustomer();
    expect(screen.queryByLabelText(/צ'ק דחוי \(עם/)).toBeNull();
    await pickMethod('העברה בנקאית');
    expect(screen.queryByLabelText(/צ'ק דחוי \(עם/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '75' } });
    fireEvent.click(screen.getByText('שמור תשלום'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ customerId: 4, method: 'bank_transfer', amount: 75 });
    expect(sent[0]).not.toHaveProperty('dueDate');
  });

  it('בטבלה מוצג אמצעי התשלום של כל תשלום', async () => {
    mockFetch(() => new Response('{}'));
    render(<PaymentsPage />);
    expect((await screen.findAllByText('מזומן')).length).toBeGreaterThan(0);
  });

  it('בחלון תשלום חדש בוחרים לקוח או ספק, ואז את השם', async () => {
    const sent: unknown[] = [];
    const suppliers = [{ supplierId: 2, supplierName: 'מטעי הגליל', soldAmount: 0, owedAmount: 0, paidAmount: 0, balance: 0, profit: 0 }];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') { sent.push({ url: String(url), body: JSON.parse(String(init.body)) }); return new Response('{}', { status: 201 }); }
      const u = String(url);
      return new Response(JSON.stringify(u.includes('seasons') ? [{ id: 1, name: 'בדיקה', year: 2026 }] : u.includes('customers') ? customers : u.includes('settlements') ? suppliers : existing));
    }) as unknown as typeof fetch;
    render(<PaymentsPage />);
    expect(screen.queryByRole('button', { name: '+ תשלום לספק' })).toBeNull();
    await openForm();
    expect(screen.getByRole('radio', { name: 'לקוח' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('שמור תשלום')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'ספק' }));
    expect(screen.queryByText('שמור תשלום')).toBeNull();
    fireEvent.focus(await screen.findByLabelText('ספק'));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'מטעי הגליל' }));
    await pickSeason();
    await pickMethod('העברה בנקאית');
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '250' } });
    fireEvent.click(screen.getByText('שמור תשלום לספק'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ body: { supplierId: 2, method: 'bank_transfer', amount: 250 } });
  });
});
