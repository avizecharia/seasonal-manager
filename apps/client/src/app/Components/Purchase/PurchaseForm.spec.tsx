import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PurchaseForm } from './PurchaseForm';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
const suppliers = [{ id: 1, name: 'ספק א' }];
const products = [
  { id: 3, name: 'אתרוג', grade: 'a', supplierId: 1, basePrice: 50, purchaseCost: 17.5 },
  { id: 4, name: 'לולב', grade: null, supplierId: 1, basePrice: 30 },
];

function mockFetch(post: (body: unknown) => Response) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === 'POST') return post(JSON.parse(String(init.body)));
    const u = String(url);
    return new Response(JSON.stringify(u.includes('suppliers') ? suppliers : u.includes('products') ? products : []));
  }) as unknown as typeof fetch;
}

async function pick(inputName: string, optionText: RegExp | string) {
  fireEvent.focus(screen.getByLabelText(inputName));
  fireEvent.mouseDown(await screen.findByRole('option', { name: optionText }));
}

describe('PurchaseForm', () => {
  it('יוצר רכישה פעילה עם שורת מוצר, כמויות ומחיר קנייה', async () => {
    let sent: unknown;
    const post = vi.fn((body: unknown) => { sent = body; return new Response(JSON.stringify({ id: 9 }), { status: 201 }); });
    mockFetch(post);
    render(<PurchaseForm season={season} onCreated={() => undefined} />);
    await pick('ספק', 'ספק א');
    await pick('מוצר בשורה 1', 'אתרוג - א');
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '10' } });
    fireEvent.click(screen.getByText('קנייה רגילה'));
    fireEvent.change(screen.getByLabelText('עלות יחידה בשורה 1'), { target: { value: '12' } });
    fireEvent.click(screen.getByText('פעילה'));
    fireEvent.click(screen.getByText('שמור רכישה'));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(sent).toMatchObject({
      seasonId: 1, supplierId: 1, type: 'regular', status: 'active',
      lines: [{ productId: 3, boxCount: 2, itemsPerBox: 10, unitCost: 12 }],
    });
    expect((sent as Record<string, unknown>)['unitCost']).toBeUndefined();
  });

  it('בחירת מוצר עם עלות קנייה ממלאת את עלות היחידה והיא ניתנת לעריכה', async () => {
    mockFetch(vi.fn(() => new Response('{}')));
    render(<PurchaseForm season={season} onCreated={() => undefined} />);
    await pick('ספק', 'ספק א');
    await pick('מוצר בשורה 1', /אתרוג/);
    const cost = screen.getByLabelText('עלות יחידה בשורה 1') as HTMLInputElement;
    expect(cost.value).toBe('17.5');
    fireEvent.change(cost, { target: { value: '20' } });
    expect(cost.value).toBe('20');
  });

  it('מוצר בלי עלות קנייה מנקה את שדה העלות', async () => {
    mockFetch(vi.fn(() => new Response('{}')));
    render(<PurchaseForm season={season} onCreated={() => undefined} />);
    await pick('ספק', 'ספק א');
    await pick('מוצר בשורה 1', /אתרוג/);
    expect((screen.getByLabelText('עלות יחידה בשורה 1') as HTMLInputElement).value).toBe('17.5');
    fireEvent.change(screen.getByLabelText('מוצר בשורה 1'), { target: { value: '' } });
    await pick('מוצר בשורה 1', /לולב/);
    expect((screen.getByLabelText('עלות יחידה בשורה 1') as HTMLInputElement).value).toBe('');
  });

  it('בחירה חוזרת באותו מוצר בשורה אחרת נחסמת עם הודעה', async () => {
    const post = vi.fn((_: unknown) => new Response('{}'));
    mockFetch(post);
    render(<PurchaseForm season={season} onCreated={() => undefined} />);
    await pick('ספק', 'ספק א');
    await pick('מוצר בשורה 1', /אתרוג/);
    fireEvent.click(screen.getByText('+ הוסף שורה'));
    await pick('מוצר בשורה 2', /אתרוג/);
    expect(await screen.findByText('המוצר כבר נמצא בשורה אחרת - הגדל את הכמות בשורה הקיימת')).toBeTruthy();
    expect((screen.getByLabelText('מוצר בשורה 2') as HTMLInputElement).value).toBe('');
    expect(post).not.toHaveBeenCalled();
  });

  it('קונסיגנציה שולחת אחוז ולא מחיר קנייה', async () => {
    let sent: unknown;
    const post = vi.fn((body: unknown) => { sent = body; return new Response(JSON.stringify({ id: 9 }), { status: 201 }); });
    mockFetch(post);
    render(<PurchaseForm season={season} onCreated={() => undefined} />);
    await pick('ספק', 'ספק א');
    await pick('מוצר בשורה 1', /לולב/);
    fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '5' } });
    fireEvent.click(screen.getByText('קונסיגנציה'));
    fireEvent.change(screen.getByLabelText(/אחוז קונסיגנציה/), { target: { value: '0.55' } });
    fireEvent.click(screen.getByText('טיוטה'));
    fireEvent.click(screen.getByText('שמור רכישה'));
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(sent).toMatchObject({ type: 'consignment', consignmentPercent: 0.55, status: 'draft', lines: [{ productId: 4, boxCount: 1, itemsPerBox: 5 }] });
    expect((sent as Record<string, unknown>)['unitCost']).toBeUndefined();
    expect(((sent as { lines: Record<string, unknown>[] }).lines[0])['unitCost']).toBeUndefined();
  });
});
