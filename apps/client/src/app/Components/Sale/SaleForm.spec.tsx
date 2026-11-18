import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SaleForm } from './SaleForm';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
const customers = [{ id: 4, name: 'לקוח בדיקה' }];
const box = (boxId: number) => ({ boxId, productName: 'לולב', itemCount: 10, unitPrice: 45, goodsType: 'regular', supplierName: 'ספק א' });
const otherBox = (boxId: number) => ({ boxId, productName: 'הדס', itemCount: 10, unitPrice: 20, goodsType: 'regular', supplierName: 'ספק א' });

function mockFetch(post: (body: unknown) => Response, boxes: unknown[] = [box(1), box(2), box(3)]) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') return post(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(String(url).includes('customers') ? customers : boxes));
  }) as unknown as typeof fetch;
}

async function pick(inputName: string, optionText: RegExp | string) {
  fireEvent.focus(screen.getByLabelText(inputName));
  fireEvent.mouseDown(await screen.findByRole('option', { name: optionText }));
}

describe('SaleForm', () => {
  it('סוג הזמנה: שלוש אפשרויות (פעילה, טיוטה, בוצעה), בלי קרדיט, ובוצעה נבחרת כברירת מחדל', async () => {
    mockFetch(vi.fn((_: unknown) => new Response('{}')));
    render(<SaleForm season={season} onSaved={() => undefined} />);
    await screen.findByLabelText('לקוח');
    expect(screen.getByText('סוג הזמנה')).toBeTruthy();
    expect(screen.queryByText(/בקרדיט/)).toBeNull();
    await waitFor(() => expect((screen.getByLabelText('סוג הזמנה') as HTMLInputElement).value).toMatch(/בוצעה/));
    fireEvent.focus(screen.getByLabelText('סוג הזמנה'));
    expect(screen.getAllByRole('option')).toHaveLength(3);
    fireEvent.mouseDown(screen.getByRole('option', { name: /טיוטה/ }));
    expect(screen.getByText('שמור טיוטה')).toBeTruthy();
  });

  it('שלושה קרטונים זהים מוצגים כפריט אחד עם כמות, ושליחה של 2 יוצרת שורה לכל קרטון', async () => {
    let sent: unknown;
    const post = vi.fn((body: unknown) => { sent = body; return new Response(JSON.stringify({ saleId: 1, total: 900 }), { status: 201 }); });
    mockFetch(post);
    render(<SaleForm season={season} onSaved={() => undefined} />);
    await screen.findByLabelText('לקוח');
    await pick('לקוח', 'לקוח בדיקה');
    fireEvent.focus(screen.getByLabelText('פריט בשורה 1'));
    expect(await screen.findAllByRole('option')).toHaveLength(1);
    fireEvent.mouseDown(screen.getByRole('option', { name: /3 קרטונים במלאי/ }));
    fireEvent.change(screen.getByLabelText('כמות קרטונים בשורה 1'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('שמור הזמנה'));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(sent).toMatchObject({ customerId: 4, mode: 'on_spot', lines: [{ boxId: 1 }, { boxId: 2 }] });
  });

  it('בחירה חוזרת באותו מוצר בשורה אחרת נחסמת עם הודעה', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post, [box(1), otherBox(2)]);
    render(<SaleForm season={season} onSaved={() => undefined} />);
    await screen.findByLabelText('לקוח');
    await pick('פריט בשורה 1', /לולב/);
    fireEvent.click(screen.getByText('+ הוסף שורה'));
    await pick('פריט בשורה 2', /לולב/);
    expect(await screen.findByText('המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת')).toBeTruthy();
    expect((screen.getByLabelText('פריט בשורה 2') as HTMLInputElement).value).toBe('');
  });

  it('כמות גדולה מהמלאי נחסמת ולא נשלחת', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<SaleForm season={season} onSaved={() => undefined} />);
    await screen.findByLabelText('לקוח');
    await pick('לקוח', 'לקוח בדיקה');
    await pick('פריט בשורה 1', /קרטונים במלאי/);
    fireEvent.change(screen.getByLabelText('כמות קרטונים בשורה 1'), { target: { value: '5' } });
    fireEvent.click(screen.getByText('שמור הזמנה'));
    expect(await screen.findByText(/במלאי רק 3 קרטונים/)).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });
});
