import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProductsPage } from './ProductsPage';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
const suppliers = [{ id: 7, name: 'ספק בדיקה' }];
const products = [{ id: 3, categoryId: 1, supplierId: 7, supplierName: 'ספק בדיקה', name: 'לולב', carryOver: false, basePrice: 45 }];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') return post(JSON.parse(String(init.body)));
    if (String(url).includes('buyers')) return new Response(JSON.stringify({ buyers: [] }));
    return new Response(JSON.stringify(String(url).includes('suppliers') ? suppliers : products));
  }) as unknown as typeof fetch;
}

async function openForm() {
  fireEvent.click(await screen.findByRole('button', { name: '+ מוצר חדש' }));
  await screen.findByRole('dialog', { name: 'מוצר חדש' });
}

describe('ProductsPage', () => {
  it('מציג מוצרים עם הספק שלהם', async () => {
    mockFetch(() => new Response('{}'));
    render(<ProductsPage season={season} />);
    expect((await screen.findAllByText('לולב')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('ספק בדיקה').length).toBeGreaterThan(0);
  });

  it('פתיחת פרטים ועריכה מהשורה שולחת PATCH עם כל הפרטים', async () => {
    const calls: { url: string; body: unknown }[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') { calls.push({ url: String(url), body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify(products[0])); }
      if (String(url).includes('buyers')) return new Response(JSON.stringify({ buyers: [] }));
      return new Response(JSON.stringify(String(url).includes('suppliers') ? suppliers : products));
    }) as unknown as typeof fetch;
    render(<ProductsPage season={season} />);
    expect(screen.queryByText('סמן שעובר')).toBeNull();
    fireEvent.click((await screen.findAllByRole('button', { name: 'פרטים ועריכה' }))[0]);
    expect(await screen.findByRole('dialog', { name: 'מוצר - לולב' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'עריכה' }));
    expect(await screen.findByRole('dialog', { name: 'עריכה - מוצר - לולב' })).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/עובר לעונה הבא/));
    fireEvent.change(screen.getByLabelText(/מחיר מכירה/), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור שינויים' }));
    await waitFor(() => expect(calls).toEqual([{ url: '/api/products/3', body: { name: 'לולב', species: null, grade: null, carryOver: true, basePrice: 50, purchaseCost: null, alertThreshold: 0 } }]));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('המוצר עודכן בהצלחה');
  });

  it('טופס המוצר סגור כברירת מחדל ונפתח בלחיצה על כפתור', async () => {
    mockFetch(() => new Response('{}'));
    render(<ProductsPage season={season} />);
    await screen.findAllByText('לולב');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('הוסף מוצר')).toBeNull();
    await openForm();
    expect(screen.getByText('הוסף מוצר')).toBeTruthy();
  });

  it('מוצר בלי ספק נדחה בלקוח ולא נשלח', async () => {
    const post = vi.fn(() => new Response('{}'));
    mockFetch(post);
    render(<ProductsPage season={season} />);
    await openForm();
    fireEvent.change(await screen.findByLabelText('שם המוצר'), { target: { value: 'מוצר חדש' } });
    fireEvent.change(screen.getByLabelText(/מחיר מכירה/), { target: { value: '10' } });
    fireEvent.click(screen.getByText('הוסף מוצר'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it('מחיקה דורשת אישור נוסף ומעבירה לארכיון כשיש היסטוריה', async () => {
    const calls: { url: string; method: string }[] = [];
    globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET' });
      if (init?.method === 'DELETE') return new Response(JSON.stringify({ deleted: false, archived: true }));
      if (init?.method === 'PATCH') return new Response(JSON.stringify(products[0]));
      if (String(url).includes('delete-preview')) return new Response(JSON.stringify({ action: 'archive', info: ['יש לו 2 רכישות ו-5 מכירות.'] }));
      if (String(url).includes('buyers')) return new Response(JSON.stringify({ buyers: [] }));
      return new Response(JSON.stringify(String(url).includes('suppliers') ? suppliers : products));
    }) as unknown as typeof fetch;
    render(<ProductsPage season={season} />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'פרטים ועריכה' }))[0]);
    await screen.findByRole('dialog', { name: 'מוצר - לולב' });
    fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    expect(await screen.findByRole('dialog', { name: 'מחיקה - המוצר "לולב"' })).toBeTruthy();
    expect(screen.getByText('יש לו 2 רכישות ו-5 מכירות.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'אישור - העברה לארכיון' }));
    await waitFor(() => expect(calls).toContainEqual({ url: '/api/products/3', method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('המוצר הועבר לארכיון');
  });

  it('מוצר תקין נשלח עם הספק שנבחר', async () => {
    const post = vi.fn(() => new Response(JSON.stringify(products[0]), { status: 201 }));
    mockFetch(post);
    render(<ProductsPage season={season} />);
    await openForm();
    fireEvent.focus(await screen.findByLabelText(/ספק \(/));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'ספק בדיקה' }));
    fireEvent.change(screen.getByLabelText('שם המוצר'), { target: { value: 'מוצר חדש' } });
    fireEvent.change(screen.getByLabelText(/מחיר מכירה/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/עלות קנייה/), { target: { value: '7' } });
    fireEvent.click(screen.getByText('הוסף מוצר'));
    await waitFor(() => expect(post).toHaveBeenCalledWith({ seasonId: 1, supplierId: 7, name: 'מוצר חדש', carryOver: true, basePrice: 10, purchaseCost: 7, alertThreshold: 0 }));
  });
});
