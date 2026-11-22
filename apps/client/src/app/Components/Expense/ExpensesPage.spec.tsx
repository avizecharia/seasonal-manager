import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ExpensesPage } from './ExpensesPage';
import { AlertsBanner } from '../Shared/AlertsBanner';

const season = { id: 2, categoryId: 2, year: 2026, name: 'מצות 2026', startDate: Date.parse('2026-02-15T00:00:00Z'), endDate: Date.parse('2026-04-05T00:00:00Z'), active: true };
const proposal = {
  fromSeasonName: 'מצות 2025',
  items: [
    { sourceId: 7, description: 'השכרת רכב', amount: 1200, spentAt: Date.parse('2025-03-20T00:00:00Z'), proposedDate: Date.parse('2026-03-20T00:00:00Z') },
    { sourceId: 8, description: 'פרסום', amount: 300, spentAt: Date.parse('2025-03-01T00:00:00Z'), proposedDate: Date.parse('2026-03-01T00:00:00Z') },
  ],
};

function mockFetch(post: (url: string, body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') return post(u, JSON.parse(String(init.body)));
    if (u.includes('carry-over')) return new Response(JSON.stringify(proposal));
    if (u.includes('reminders')) return new Response(JSON.stringify([{ sourceId: 7, description: 'השכרת רכב', amount: 1200, expectedDate: Date.parse('2026-03-20T00:00:00Z'), daysLeft: 3 }]));
    if (u.includes('due-checks')) return new Response(JSON.stringify([{ id: 1, customerName: 'דוד', amount: 500, dueDate: Date.parse('2026-03-18T00:00:00Z'), daysLeft: 0 }]));
    return new Response('[]');
  }) as unknown as typeof fetch;
}

async function openForm() {
  fireEvent.click(await screen.findByRole('button', { name: '+ הוצאה חדשה' }));
  await screen.findByRole('dialog', { name: 'הוצאה חדשה' });
}

describe('ExpensesPage', () => {
  it('מציע העברה, ושום דבר לא נשלח עד אישור; נשלחות רק ההוצאות שסומנו', async () => {
    const sent: { url: string; body: unknown }[] = [];
    mockFetch((url, body) => { sent.push({ url, body }); return new Response('[]', { status: 201 }); });
    render(<ExpensesPage season={season} />);
    const approve = await screen.findByText(/אשר והעבר \(0\)/);
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByLabelText(/השכרת רכב/));
    fireEvent.click(await screen.findByText(/אשר והעבר \(1\)/));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ url: '/api/expenses/carry-over', body: { seasonId: 2, sourceIds: [7] } });
  });

  it('טופס ההוצאה סגור כברירת מחדל ונפתח בלחיצה על כפתור', async () => {
    mockFetch(() => new Response('{}'));
    render(<ExpensesPage season={season} />);
    await screen.findByText(/אשר והעבר/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('הוסף הוצאה')).toBeNull();
    await openForm();
    expect(screen.getByText('הוסף הוצאה')).toBeTruthy();
  });

  it('הוצאה בלי תיאור נדחית בלקוח, ותקינה נשלחת', async () => {
    const sent: unknown[] = [];
    mockFetch((_u, body) => { sent.push(body); return new Response('{}', { status: 201 }); });
    render(<ExpensesPage season={season} />);
    await openForm();
    fireEvent.click(await screen.findByText('הוסף הוצאה'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(sent).toEqual([]);
    fireEvent.change(screen.getByLabelText('תיאור'), { target: { value: 'חשמל' } });
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('תאריך'), { target: { value: '2026-03-02' } });
    fireEvent.click(screen.getByText('הוסף הוצאה'));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ seasonId: 2, description: 'חשמל', amount: 80, spentAt: Date.parse('2026-03-02T00:00:00Z') });
  });
});

describe('ExpensesPage - עריכה', () => {
  it('לחיצה על הוצאה ידנית פותחת פופאפ עריכה ושמירה שולחת PATCH', async () => {
    const calls: { url: string; method?: string; body: unknown }[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      if (init?.method === 'PATCH') { calls.push({ url: u, method: 'PATCH', body: JSON.parse(String(init.body)) }); return new Response('{}'); }
      if (u.includes('carry-over')) return new Response(JSON.stringify({ items: [] }));
      if (u.includes('reminders')) return new Response('[]');
      return new Response(JSON.stringify([{ id: 5, seasonId: 2, description: 'חשמל', amount: 80, spentAt: Date.parse('2026-03-02T00:00:00Z') }]));
    }) as unknown as typeof fetch;
    render(<MemoryRouter><ExpensesPage season={season} /></MemoryRouter>);
    fireEvent.click((await screen.findAllByText('חשמל'))[0]);
    expect(await screen.findByRole('dialog', { name: 'הוצאה - חשמל' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'עריכה' }));
    expect(await screen.findByRole('dialog', { name: 'עריכה - הוצאה - חשמל' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/סכום/), { target: { value: '95' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור שינויים' }));
    await waitFor(() => expect(calls).toEqual([{ url: '/api/expenses/5', method: 'PATCH', body: { description: 'חשמל', amount: 95, spentAt: Date.parse('2026-03-02T00:00:00Z') } }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('ההוצאה עודכנה בהצלחה');
  });

  it('הוצאת סחורה נערכת דרך עלות ליחידה של הרכישה', async () => {
    const calls: { url: string; method?: string; body?: string }[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method, body: init?.body as string | undefined });
      if (u.includes('carry-over')) return new Response(JSON.stringify({ items: [] }));
      if (u.includes('reminders')) return new Response('[]');
      if (u.includes('/goods/')) return new Response(JSON.stringify({ id: -3, seasonId: 2, description: 'סחורה מספק Test', amount: 250, spentAt: Date.parse('2026-11-12T00:00:00Z'), kind: 'goods', unitCost: 25, itemCount: 10 }));
      return new Response(JSON.stringify([{ id: -3, seasonId: 2, description: 'סחורה מספק Test', amount: 200, spentAt: Date.parse('2026-11-12T00:00:00Z'), kind: 'goods', purchaseId: 9, unitCost: 20, itemCount: 10 }]));
    }) as unknown as typeof fetch;
    render(<MemoryRouter><ExpensesPage season={season} /></MemoryRouter>);
    fireEvent.click((await screen.findAllByText('סחורה מספק Test'))[0]);
    expect(await screen.findByRole('dialog', { name: 'הוצאת סחורה - סחורה מספק Test' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'עריכה' }));
    expect(await screen.findByRole('dialog', { name: 'עריכה - הוצאת סחורה - סחורה מספק Test' })).toBeTruthy();
    expect(screen.getByText('לרכישות').closest('a')?.getAttribute('href')).toBe('/season/2/purchases');
    fireEvent.change(screen.getByLabelText('עלות ליחידה (₪)'), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור שינויים' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/api/expenses/goods/3') && c.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PATCH')!.body!)).toEqual({ unitCost: 25 });
  });

  it('הוצאת סחורה במחיר לארגז נערכת במחיר לארגז ושומרת על הבסיס', async () => {
    const calls: { url: string; method?: string; body?: string }[] = [];
    const row = { id: -3, seasonId: 2, description: 'סחורה מספק Test', amount: 500, spentAt: Date.parse('2026-11-12T00:00:00Z'), kind: 'goods', purchaseId: 9, unitCost: 0, boxPrice: 100, itemCount: 100, boxCount: 5 };
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method, body: init?.body as string | undefined });
      if (u.includes('carry-over')) return new Response(JSON.stringify({ items: [] }));
      if (u.includes('reminders')) return new Response('[]');
      if (u.includes('/goods/')) return new Response(JSON.stringify({ ...row, amount: 600, boxPrice: 120 }));
      return new Response(JSON.stringify([row]));
    }) as unknown as typeof fetch;
    render(<MemoryRouter><ExpensesPage season={season} /></MemoryRouter>);
    fireEvent.click((await screen.findAllByText('סחורה מספק Test'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'עריכה' }));
    const input = (await screen.findByLabelText('מחיר לארגז (₪)')) as HTMLInputElement;
    expect(input.value).toBe('100');
    fireEvent.change(input, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור שינויים' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(JSON.parse(calls.find((c) => c.method === 'PATCH')!.body!)).toEqual({ boxPrice: 120 });
  });
});

describe('AlertsBanner', () => {
  it('מציג התראה על צ׳ק שמגיע זמן פירעונו ועל הוצאה חוזרת קרובה', async () => {
    mockFetch(() => new Response('{}'));
    render(<AlertsBanner seasonId={2} />);
    expect(await screen.findByText(/צ'ק של דוד.*ממתין לפירעון היום/)).toBeTruthy();
    expect(screen.getByText(/הוצאה חוזרת צפויה בעוד 3 ימים: השכרת רכב/)).toBeTruthy();
  });

  it('בלי התראות לא מציג כלום', async () => {
    globalThis.fetch = vi.fn(async () => new Response('[]')) as unknown as typeof fetch;
    const { container } = render(<AlertsBanner seasonId={2} />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(3));
    expect(container.querySelector('.alerts')).toBeNull();
  });
});
