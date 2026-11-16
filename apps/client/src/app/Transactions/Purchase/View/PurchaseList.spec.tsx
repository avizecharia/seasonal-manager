import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PurchaseLineStatus, PurchaseStatus, GoodsType } from '@seasonal-manager/shared-types';
import { PurchaseList } from './PurchaseList';

vi.mock('../../../Product/Service/Product.servise', () => ({
  fetchProducts: vi.fn(async () => [
    { id: 3, name: 'אתרוג', grade: 'a', supplierId: 1, basePrice: 50 },
    { id: 4, name: 'לולב', grade: null, supplierId: 1, basePrice: 30 },
  ]),
}));

const line = (over: object = {}) => ({
  id: 11, productId: 3, productName: 'אתרוג', gradeLabel: 'א', boxCount: 10, itemsPerBox: 5, unitCost: 12,
  arrivedBoxCount: 0, status: PurchaseLineStatus.Pending, arrivedAt: null, remainderClosedAt: null, ...over,
});
const purchase = (over: object = {}, lines = [line()]) => ({
  id: 7, seasonId: 1, supplierId: 1, supplierName: 'ספק א', type: GoodsType.Regular, status: PurchaseStatus.Draft,
  consignmentPercent: null, createdAt: '2026-09-01', activatedAt: null, fulfilledAt: null, lines, ...over,
});

function render_list(actions: object) {
  return render(<MemoryRouter><PurchaseList seasonId={1} actions={actions as never} /></MemoryRouter>);
}

describe('PurchaseList', () => {
  it('טיוטה: כפתור הפעל, ובפירוט אפשר להסיר שורה אבל לא לסמן הגעה', async () => {
    const actions = { purchases: [purchase()], error: null, reload: vi.fn(), activate: vi.fn(async () => undefined), arriveLine: vi.fn(), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn(async () => undefined) };
    render_list(actions);
    fireEvent.click((await screen.findAllByText('הפעל'))[0]);
    expect(actions.activate).toHaveBeenCalledWith(7);
    fireEvent.click(screen.getAllByText('ספק א')[0]);
    fireEvent.click((await screen.findAllByRole('button', { name: 'הסר' }))[0]);
    expect(actions.removeLine).toHaveBeenCalledWith(7, 11);
    expect(screen.queryByText('הגיע')).toBeNull();
  });

  it('פעילה: סימון הגעה מלאה וחלקית, וסימון לא יגיע', async () => {
    const actions = {
      purchases: [purchase({ status: PurchaseStatus.Active, activatedAt: '2026-09-02' })], error: null, reload: vi.fn(),
      activate: vi.fn(), arriveLine: vi.fn(async () => ({ boxesCreated: 4 })), markNotArriving: vi.fn(async () => undefined), addLine: vi.fn(), removeLine: vi.fn(),
    };
    render_list(actions);
    fireEvent.click((await screen.findAllByText('ספק א'))[0]);
    const qty = (await screen.findAllByLabelText('כמות שהגיעה עבור אתרוג'))[0];
    fireEvent.change(qty, { target: { value: '4' } });
    fireEvent.click(screen.getAllByText('הגיע')[0]);
    await waitFor(() => expect(actions.arriveLine).toHaveBeenCalledWith(7, 11, 4));
    expect((await screen.findAllByText('נוספו 4 קרטונים למלאי'))[0]).toBeTruthy();
    fireEvent.click(screen.getAllByText('לא יגיע')[0]);
    await waitFor(() => expect(actions.markNotArriving).toHaveBeenCalledWith(7, 11));
  });

  it('הושלמה: שורה שהגיעה מציגה כמות, שורה שלא תגיע מסומנת, ויש קישור הפק קבלה', async () => {
    const lines = [
      line({ status: PurchaseLineStatus.Arrived, arrivedBoxCount: 6, arrivedAt: '2026-09-20' }),
      line({ id: 12, productId: 4, productName: 'לולב', gradeLabel: undefined, status: PurchaseLineStatus.NotArriving }),
    ];
    const actions = { purchases: [purchase({ status: PurchaseStatus.Fulfilled, fulfilledAt: '2026-09-21' }, lines)], error: null, reload: vi.fn(), activate: vi.fn(), arriveLine: vi.fn(), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn() };
    render_list(actions);
    fireEvent.click((await screen.findAllByText('ספק א'))[0]);
    expect((await screen.findAllByText('הגיע (6/10) - מצב היתרה לא תועד'))[0]).toBeTruthy();
    expect(screen.getAllByText('לא יגיע').length).toBeGreaterThan(0);
    expect(screen.queryByLabelText('כמות שהגיעה עבור אתרוג')).toBeNull();
    expect(screen.getAllByText('הפק קבלה')[0].closest('a')?.getAttribute('href')).toBe('/season/1/purchases/7/doc');
  });

  it('פרטים ומעקב הגעה נפתחים בפופאפ וסוגרים אותו', async () => {
    const actions = { purchases: [purchase({ status: PurchaseStatus.Active, activatedAt: '2026-09-02' })], error: null, reload: vi.fn(), activate: vi.fn(), arriveLine: vi.fn(), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn() };
    render_list(actions);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click((await screen.findAllByText('פרטים ומעקב הגעה'))[0]);
    const dialog = await screen.findByRole('dialog', { name: 'פרטים ומעקב הגעה - ספק א' });
    expect(dialog.textContent).toContain('הגיע');
    fireEvent.click(screen.getByText('סגור'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('שגיאת שרת בסימון הגעה מוצגת ולא נופלת', async () => {
    const actions = {
      purchases: [purchase({ status: PurchaseStatus.Active, activatedAt: '2026-09-02' })], error: null, reload: vi.fn(),
      activate: vi.fn(), arriveLine: vi.fn(async () => { throw new Error('הוזמנו 10 קרטונים - אי אפשר לסמן שהגיעו יותר'); }),
      markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn(),
    };
    render_list(actions);
    fireEvent.click((await screen.findAllByText('ספק א'))[0]);
    fireEvent.click((await screen.findAllByText('הגיע'))[0]);
    expect((await screen.findAllByText(/אי אפשר לסמן שהגיעו יותר/))[0]).toBeTruthy();
  });

  it('הגעה חלקית: מציג כמה ממתינים, ברירת המחדל היא היתרה, ואפשר לסגור את השאר', async () => {
    const actions = {
      purchases: [purchase({ status: PurchaseStatus.Active, activatedAt: '2026-09-02' }, [line({ arrivedBoxCount: 6, arrivedAt: '2026-09-20' })])], error: null, reload: vi.fn(),
      activate: vi.fn(), arriveLine: vi.fn(async () => ({ boxesCreated: 4 })), markNotArriving: vi.fn(async () => undefined), addLine: vi.fn(), removeLine: vi.fn(),
    };
    render_list(actions);
    fireEvent.click(screen.getAllByText('ספק א')[0]);
    expect((await screen.findAllByText('הגיעו 6/10, ממתינים 4'))[0]).toBeTruthy();
    const qty = (await screen.findAllByLabelText('כמות שהגיעה עבור אתרוג'))[0] as HTMLInputElement;
    expect(qty.value).toBe('4');
    fireEvent.click(screen.getAllByText('הגיע')[0]);
    await waitFor(() => expect(actions.arriveLine).toHaveBeenCalledWith(7, 11, 4));
    fireEvent.click(screen.getAllByText('השאר לא יגיע')[0]);
    await waitFor(() => expect(actions.markNotArriving).toHaveBeenCalledWith(7, 11));
    expect(screen.getAllByText('בטל הגעה').length).toBeGreaterThan(0);
  });

  it('סגירת יתרה מפורשת מוצגת כך, ושורה שהגיעה במלואה מציגה רק את הכמות', async () => {
    const lines = [
      line({ status: PurchaseLineStatus.Arrived, arrivedBoxCount: 6, arrivedAt: '2026-09-20', remainderClosedAt: '2026-09-21' }),
      line({ id: 12, productId: 4, productName: 'לולב', gradeLabel: undefined, status: PurchaseLineStatus.Arrived, arrivedBoxCount: 10, arrivedAt: '2026-09-20' }),
    ];
    const actions = { purchases: [purchase({ status: PurchaseStatus.Fulfilled, fulfilledAt: '2026-09-21' }, lines)], error: null, reload: vi.fn(), activate: vi.fn(), arriveLine: vi.fn(), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn() };
    render_list(actions);
    fireEvent.click(screen.getAllByText('ספק א')[0]);
    expect((await screen.findAllByText('הגיע (6/10) - השאר סומן שלא יגיע'))[0]).toBeTruthy();
    expect(screen.getAllByText('הגיע (10/10)').length).toBeGreaterThan(0);
  });

  it('לחיצה כפולה על הגיע שולחת בקשה אחת בלבד וחוסמת עד שהיא חוזרת', async () => {
    let finish: (v: { boxesCreated: number }) => void = () => undefined;
    const actions = {
      purchases: [purchase({ status: PurchaseStatus.Active, activatedAt: '2026-09-02' })], error: null, reload: vi.fn(),
      activate: vi.fn(), arriveLine: vi.fn(() => new Promise((res) => { finish = res as never; })), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn(),
    };
    render_list(actions);
    fireEvent.click(screen.getAllByText('ספק א')[0]);
    const qty = (await screen.findAllByLabelText('כמות שהגיעה עבור אתרוג'))[0];
    fireEvent.change(qty, { target: { value: '2' } });
    const btn = screen.getAllByText('הגיע')[0];
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(actions.arriveLine).toHaveBeenCalledTimes(1);
    expect((await screen.findAllByText('מבצע...')).length).toBeGreaterThan(0);
    finish({ boxesCreated: 2 });
    await waitFor(() => expect(screen.queryByText('מבצע...')).toBeNull());
  });

  it('לחיצה כפולה על הפעל שולחת בקשה אחת, ומשתחררת גם אחרי כשל', async () => {
    let fail: (e: Error) => void = () => undefined;
    const activate = vi.fn().mockImplementationOnce(() => new Promise((_, rej) => { fail = rej; })).mockResolvedValue(undefined);
    render_list({ purchases: [purchase()], error: null, reload: vi.fn(), activate, arriveLine: vi.fn(), markNotArriving: vi.fn(), addLine: vi.fn(), removeLine: vi.fn() });
    const btn = (await screen.findAllByText('הפעל'))[0];
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(activate).toHaveBeenCalledTimes(1);
    fail(new Error('נכשל'));
    expect(await screen.findByText('נכשל')).toBeTruthy();
    fireEvent.click((await screen.findAllByText('הפעל'))[0]);
    expect(activate).toHaveBeenCalledTimes(2);
  });
});


