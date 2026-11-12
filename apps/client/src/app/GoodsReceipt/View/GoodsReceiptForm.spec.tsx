import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GoodsType, PurchaseStatus } from '@seasonal-manager/shared-types';
import { GoodsReceiptForm } from './GoodsReceiptForm';
import { formToInput } from '../Helpers/GoodsReceipt.helpers';

const seasons = [{ id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: '2026-09-01', endDate: '2026-10-10', active: true }];
const purchases = [
  { id: 11, seasonId: 1, supplierId: 7, supplierName: 'ספק בדיקה', type: GoodsType.Regular, status: PurchaseStatus.Active, unitCost: null, consignmentPercent: null, createdAt: '', activatedAt: '', fulfilledAt: null, receiptCount: 0 },
  { id: 12, seasonId: 1, supplierId: 7, supplierName: 'ספק בדיקה', type: GoodsType.Consignment, status: PurchaseStatus.Active, unitCost: null, consignmentPercent: 25, createdAt: '', activatedAt: '', fulfilledAt: null, receiptCount: 0 },
  { id: 13, seasonId: 1, supplierId: 7, supplierName: 'ספק טיוטה', type: GoodsType.Regular, status: PurchaseStatus.Draft, unitCost: null, consignmentPercent: null, createdAt: '', activatedAt: null, fulfilledAt: null, receiptCount: 0 },
];
const products = [{ id: 3, categoryId: 1, name: 'לולב', basePrice: 45 }];

function mockFetch(post?: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    if (init?.method === 'POST') return post ? post(JSON.parse(String(init.body))) : new Response('{}');
    const data = u.includes('seasons') ? seasons : u.includes('purchases') ? purchases : products;
    return new Response(JSON.stringify(data));
  }) as unknown as typeof fetch;
}

async function pick(inputName: string, optionText: string) {
  fireEvent.focus(screen.getByLabelText(inputName));
  fireEvent.mouseDown(await screen.findByRole('option', { name: optionText }));
}

describe('formToInput', () => {
  const base = { seasonId: '1', purchaseId: '11', unitCost: '12', receivedAt: '2026-09-10', lines: [{ productId: '3', boxCount: '2', itemsPerBox: '10' }] };
  it('ממיר מחרוזות למספרים', () => {
    expect(formToInput(base)).toMatchObject({ seasonId: 1, purchaseId: 11, unitCost: 12, lines: [{ productId: 3, boxCount: 2, itemsPerBox: 10 }] });
  });
  it('מחיר ריק לא נשלח', () => {
    const r = formToInput({ ...base, unitCost: '' }) as Record<string, unknown>;
    expect('unitCost' in r).toBe(false);
  });
});

describe('GoodsReceiptForm', () => {
  it('רכישות בטיוטה לא מוצעות לבחירה', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    fireEvent.focus(await screen.findByLabelText('רכישה'));
    expect(await screen.findAllByRole('option')).toHaveLength(2);
    expect(screen.queryByRole('option', { name: /ספק טיוטה/ })).toBeNull();
  });

  it('שדה מחיר קנייה מופיע רק לרכישה רגילה', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    await pick('רכישה', 'ספק בדיקה - קונסיגנציה');
    expect(screen.queryByLabelText(/מחיר קנייה/)).toBeNull();
    fireEvent.change(screen.getByLabelText('רכישה'), { target: { value: '' } });
    await pick('רכישה', 'ספק בדיקה - קנייה רגילה');
    expect(await screen.findByLabelText(/מחיר קנייה/)).toBeTruthy();
  });

  it('מוצרים נטענים רק אחרי בחירת רכישה ורק של הספק שלה', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    const productCalls = () => (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0])).filter((u) => u.includes('/products'));
    expect(screen.getByPlaceholderText('בחר רכישה קודם')).toBeTruthy();
    expect(productCalls().length).toBe(0);
    await pick('רכישה', 'ספק בדיקה - קנייה רגילה');
    await waitFor(() => expect(productCalls()).toEqual(['/api/products?seasonId=1&supplierId=7']));
  });

  it('בחירה חוזרת באותו מוצר בשורה אחרת נחסמת עם הודעה', async () => {
    mockFetch();
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    await pick('רכישה', 'ספק בדיקה - קנייה רגילה');
    await pick('מוצר בשורה 1', 'לולב');
    fireEvent.click(screen.getByText('+ הוסף שורה'));
    await pick('מוצר בשורה 2', 'לולב');
    expect(await screen.findByText('המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת')).toBeTruthy();
    expect((screen.getByLabelText('מוצר בשורה 2') as HTMLInputElement).value).toBe('');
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
    await pick('רכישה', 'ספק בדיקה - קנייה רגילה');
    await pick('מוצר בשורה 1', 'לולב');
    fireEvent.change(screen.getByLabelText('מחיר קנייה ליחידה (₪)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('שמור קבלה'));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(2));
    expect(sent).toMatchObject({ seasonId: 1, purchaseId: 11, unitCost: 12, lines: [{ productId: 3, boxCount: 2, itemsPerBox: 10 }] });
    expect(sent).not.toHaveProperty('supplierId');
  });

  it('שגיאת שרת מוצגת למשתמש', async () => {
    mockFetch(() => new Response(JSON.stringify({ message: 'קלט לא תקין', errors: ['שגיאה מהשרת'] }), { status: 400 }));
    render(<GoodsReceiptForm onSaved={() => undefined} />);
    await pick('רכישה', 'ספק בדיקה - קנייה רגילה');
    await pick('מוצר בשורה 1', 'לולב');
    fireEvent.change(screen.getByLabelText('מחיר קנייה ליחידה (₪)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '1' } });
    fireEvent.click(screen.getByText('שמור קבלה'));
    expect(await screen.findByText('שגיאה מהשרת')).toBeTruthy();
  });
});
