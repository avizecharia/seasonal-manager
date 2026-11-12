import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GoodsType } from '@seasonal-manager/shared-types';
import { GoodsReceiptForm } from './GoodsReceiptForm';
import { formToInput } from '../Helpers/GoodsReceipt.helpers';

const seasons = [{ id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: '2026-09-01', endDate: '2026-10-10', active: true }];
const suppliers = [{ id: 7, name: 'ספק בדיקה' }];
const products = [{ id: 3, categoryId: 1, name: 'לולב', basePrice: 45 }];

function mockFetch(post?: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') return post ? post(JSON.parse(String(init.body))) : new Response('{}');
    const data = u.includes('seasons') ? seasons : u.includes('suppliers') ? suppliers : products;
    return new Response(JSON.stringify(data));
  }) as unknown as typeof fetch;
}

async function pick(inputName: string, optionText: string) {
  fireEvent.focus(screen.getByLabelText(inputName));
  fireEvent.mouseDown(await screen.findByRole('option', { name: optionText }));
}

describe('formToInput', () => {
  const base = { seasonId: '1', supplierId: '7', percent: '25', unitCost: '', receivedAt: '2026-09-10', lines: [{ productId: '3', boxCount: '2', itemsPerBox: '10' }] };
  it('קונסיגנציה שולחת אחוז ולא מחיר', () => {
    expect(formToInput({ ...base, type: GoodsType.Consignment })).toMatchObject({ consignmentPercent: 25 });
  });
  it('קנייה רגילה לא שולחת אחוז, גם אם נשאר בשדה', () => {
    const r = formToInput({ ...base, type: GoodsType.Regular }) as Record<string, unknown>;
    expect('consignmentPercent' in r).toBe(false);
  });
});

describe('GoodsReceiptForm', () => {
  it('שדה אחוז מופיע רק בקונסיגנציה', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    expect(screen.queryByText(/אחוז לספק/)).toBeNull();
    fireEvent.click(screen.getByLabelText('קונסיגנציה'));
    expect(screen.getByText(/אחוז לספק/)).toBeTruthy();
  });

  it('מוצרים נטענים רק אחרי בחירת ספק ורק של הספק שנבחר', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    const productCalls = () => (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/products'));
    expect(screen.getByPlaceholderText('בחר ספק קודם')).toBeTruthy();
    expect(productCalls().length).toBe(0);
    await pick('ספק', 'ספק בדיקה');
    await waitFor(() => expect(productCalls()).toEqual(['/api/products?seasonId=1&supplierId=7']));
  });

  it('שליחה ריקה מציגה שגיאות ולא קוראת ל-API', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    fireEvent.click(screen.getByText('שמור קבלה'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    const posts = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => c[1]?.method === 'POST');
    expect(posts.length).toBe(0);
  });

  it('קבלה תקינה נשלחת ומדווחת כמה קרטונים נוצרו', async () => {
    let sent: unknown;
    mockFetch((b) => { sent = b; return new Response(JSON.stringify({ goodsReceiptId: 1, boxesCreated: 2 })); });
    const onSaved = vi.fn();
    render(<GoodsReceiptForm onSaved={onSaved} />);
    await pick('ספק', 'ספק בדיקה');
    await pick('מוצר בשורה 1', 'לולב');
    fireEvent.change(screen.getByLabelText('מחיר קנייה ליחידה (₪)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('שמור קבלה'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(2));
    expect(sent).toMatchObject({ seasonId: 1, supplierId: 7, type: 'regular', unitCost: 12, lines: [{ productId: 3, boxCount: 2, itemsPerBox: 10 }] });
  });

  it('שגיאת שרת מוצגת למשתמש', async () => {
    mockFetch(() => new Response(JSON.stringify({ message: 'קלט לא תקין', errors: ['שגיאה מהשרת'] }), { status: 400 }));
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    await pick('ספק', 'ספק בדיקה');
    await pick('מוצר בשורה 1', 'לולב');
    fireEvent.change(screen.getByLabelText('מחיר קנייה ליחידה (₪)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '1' } });
    fireEvent.click(screen.getByText('שמור קבלה'));
    expect(await screen.findByText('שגיאה מהשרת')).toBeTruthy();
  });
});

describe('בחירה בהקלדה', () => {
  it('הקלדה מסננת את הספקים ולא בוחרת עד שבוחרים אפשרות', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    const input = screen.getByLabelText('ספק') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'בדי' } });
    expect(await screen.findByRole('option', { name: 'ספק בדיקה' })).toBeTruthy();
    fireEvent.change(input, { target: { value: 'לא קיים' } });
    expect(await screen.findByText('לא נמצאו תוצאות')).toBeTruthy();
  });
});

