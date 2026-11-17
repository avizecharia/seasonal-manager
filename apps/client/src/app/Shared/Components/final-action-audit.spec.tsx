import { OrdersPage } from '../../Transactions/Sale/View/OrdersPage';
import { ProductsPage } from '../../Product/View/ProductsPage';
import { SuppliersPage } from '../../Partners/Supplier/View/SuppliersPage';
import { CustomersPage } from '../../Partners/Customer/View/CustomersPage';
import { MemoryRouter } from 'react-router-dom';
import { PurchaseList } from '../../Transactions/Purchase/View/PurchaseList';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { ApiError, EntityDetailsFlow, NoticeHost } from '@seasonal-manager/client-utils';
import { NotesSection } from '@seasonal-manager/client-utils';
import { ProductDetails } from '../../Product/View/ProductDetails';
import { CustomerDetails } from '../../Partners/Customer/View/CustomerDetails';
import { SupplierDetails } from '../../Partners/Supplier/View/SupplierDetails';
import * as products from '../../Product/Service/Product.servise';
import * as customers from '../../Partners/Customer/Service/Customer.servise';
import * as suppliers from '../../Partners/Supplier/Service/Supplier.servise';
import { useNewSeasonForm } from '../../Season/Control/Season.controll';
import * as seasons from '../../Season/Service/Season.servise';
import { useClosing } from '../../Closing/Control/Closing.controll';
import { useCarryOver } from '../../Expense/Control/Expense.controll';
import * as closing from '../../Closing/Service/Closing.servise';
import * as expense from '../../Expense/Service/Expense.servise';
const pending = () => new Promise<never>(() => { });
function twice(button: HTMLElement) { act(() => { button.dispatchEvent(new MouseEvent('click', { bubbles: true })); button.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); }
beforeEach(() => { globalThis.fetch = vi.fn(async () => new Response('{}')) as typeof fetch; });
afterEach(() => vi.restoreAllMocks());
describe('final action audit same-tick pending guards', () => {
    it('delete confirmation starts exactly one pending request', async () => {
        const confirm = vi.fn(pending);
        render(<EntityDetailsFlow title="record" onClose={() => { }} view={<div>record</div>} deleteFlow={{ entityName: 'record', preview: async () => ({ action: 'delete', info: ['delete'] } as never), confirm, onDone: () => { } }}/>);
        fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
        const button = await screen.findByRole('button', { name: 'אישור מחיקה' });
        twice(button);
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(button).toHaveProperty('disabled', true);
    });
    it('note save starts exactly one pending request', () => {
        const save = vi.fn(pending);
        render(<NotesSection value="old" save={save}/>);
        fireEvent.click(screen.getByRole('button', { name: 'ערוך הערה' }));
        const button = screen.getByRole('button', { name: 'שמור הערה' });
        twice(button);
        expect(save).toHaveBeenCalledTimes(1);
        expect(button).toHaveProperty('disabled', true);
    });
    it('closing approval starts exactly one pending request', async () => {
        vi.spyOn(closing, 'fetchClosingProposal').mockResolvedValue({ items: [] } as never);
        const approve = vi.spyOn(closing, 'approveClosing').mockImplementation(pending);
        const hook = renderHook(() => useClosing(1));
        await waitFor(() => expect(hook.result.current.proposal).toBeTruthy());
        act(() => { void hook.result.current.approve(); void hook.result.current.approve(); });
        expect(approve).toHaveBeenCalledTimes(1);
        expect(hook.result.current.saving).toBe(true);
    });
    it('carryover approval starts exactly one pending request', () => {
        const approve = vi.spyOn(expense, 'approveCarryOver').mockImplementation(pending);
        const hook = renderHook(() => useCarryOver(1, [1], () => { }));
        act(() => { void hook.result.current.approve(); void hook.result.current.approve(); });
        expect(approve).toHaveBeenCalledTimes(1);
        expect(hook.result.current.saving).toBe(true);
    });
});
describe('restore failure and new season action lifecycle', () => {
    for (const kind of ['product', 'customer', 'supplier'])
        it(`${kind} restore blocks duplicate and shows failure then allows retry`, async () => {
            let reject!: (e: Error) => void;
            const job = new Promise<void>((_, r) => { reject = r; });
            const restore = kind === 'product' ? vi.spyOn(products, 'restoreArchivedProduct').mockReturnValue(job) : kind === 'customer' ? vi.spyOn(customers, 'restoreArchivedCustomer').mockReturnValue(job) : vi.spyOn(suppliers, 'restoreArchivedSupplier').mockReturnValue(job);
            vi.spyOn(products, 'fetchProductBuyers').mockResolvedValue({ buyers: [], totalQuantity: 0, totalAmount: 0 } as never);
            globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ balance: 0, ordersTotal: 0, paid: 0, season: { waitingDeliveryTotal: 0, deliveredTotal: 0, total: 0 }, seasons: [] }))) as typeof fetch;
            const onChanged = vi.fn(), onClose = vi.fn();
            const common = { onClose, onChanged, onDeleted: vi.fn() };
            render(<><NoticeHost />{kind === 'product' ? <ProductDetails {...common} seasonId={1} product={{ id: 1, name: 'QA', basePrice: 1, archivedAt: Date.parse('2026-01-01T00:00:00Z') } as never}/> : kind === 'customer' ? <CustomerDetails {...common} season={{ id: 1, name: 'QA' } as never} customer={{ id: 1, name: 'QA', archivedAt: Date.parse('2026-01-01T00:00:00Z') } as never} onReport={() => { }} onPurchases={() => { }}/> : <SupplierDetails {...common} settlement={{ supplierId: 1, supplierName: 'QA', balance: 0, soldAmount: 0, owedAmount: 0, paidAmount: 0, archivedAt: Date.parse('2026-01-01T00:00:00Z') } as never}/>}</>);
            const button = screen.getByRole('button', { name: 'שחזר מהארכיון' });
            twice(button);
            expect(restore).toHaveBeenCalledTimes(1);
            expect(button).toHaveProperty('disabled', true);
            await act(async () => reject(new Error('controlled restore failure')));
            expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'controlled restore failure');
            expect(button).toHaveProperty('disabled', false);
            expect(onChanged).not.toHaveBeenCalled();
            expect(onClose).not.toHaveBeenCalled();
            restore.mockResolvedValueOnce(undefined);
            fireEvent.click(button);
            await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
            expect(onClose).toHaveBeenCalledTimes(1);
            expect(restore).toHaveBeenCalledTimes(2);
        });
    it('new season blocks same-tick submit while preserving valid input', () => {
        const create = vi.spyOn(seasons, 'createSeasonWithCategory').mockImplementation(pending);
        const hook = renderHook(() => useNewSeasonForm(() => { }));
        act(() => { hook.result.current.setField('category', 'QA'); hook.result.current.setField('year', '2026'); hook.result.current.setField('startDate', '2026-01-01'); hook.result.current.setField('endDate', '2026-12-31'); });
        act(() => { void hook.result.current.submit({ preventDefault() { } } as never); void hook.result.current.submit({ preventDefault() { } } as never); });
        expect(create).toHaveBeenCalledTimes(1);
        expect(hook.result.current.saving).toBe(true);
    });
});
it('purchase undo confirmation starts exactly one request under repeated click', async () => {
    const undoArrival = vi.fn(pending);
    const actions = { purchases: [{ id: 1, seasonId: 1, supplierId: 1, supplierName: 'QA supplier', type: 'regular', status: 'active', lines: [{ id: 2, productName: 'QA product', productId: 1, boxCount: 2, arrivedBoxCount: 2, itemsPerBox: 1, unitCost: 1, status: 'arrived' }] }], error: null, reload: vi.fn(), undoArrival };
    render(<MemoryRouter><PurchaseList seasonId={1} actions={actions as never}/></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'פרטים ומעקב הגעה' }));
    fireEvent.click(await screen.findByRole('button', { name: 'בטל הגעה' }));
    const button = screen.getByRole('button', { name: 'אישור ביטול הגעה' });
    twice(button);
    expect(undoArrival).toHaveBeenCalledTimes(1);
    expect(undoArrival).toHaveBeenCalledWith(1, 2);
    expect(button).toHaveProperty('disabled', true);
});
it('note failure releases guard, preserves draft, and retry succeeds once', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('controlled note failure')).mockResolvedValueOnce(undefined);
    render(<NotesSection value="old" save={save}/>);
    fireEvent.click(screen.getByRole('button', { name: 'ערוך הערה' }));
    fireEvent.change(screen.getByLabelText('הערות'), { target: { value: 'new' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמור הערה' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'controlled note failure');
    expect(screen.getByLabelText('הערות')).toHaveProperty('value', 'new');
    fireEvent.click(screen.getByRole('button', { name: 'שמור הערה' }));
    await waitFor(() => expect(screen.getByText('new')).toBeTruthy());
    expect(save).toHaveBeenCalledTimes(2);
});
it('delete failure keeps confirmation and retry releases immediate guard', async () => {
    const confirm = vi.fn().mockRejectedValueOnce(new Error('controlled delete failure')).mockResolvedValueOnce({ action: 'delete' });
    const done = vi.fn();
    render(<EntityDetailsFlow title="record" onClose={() => { }} view={<div>record</div>} deleteFlow={{ entityName: 'record', preview: async () => ({ action: 'delete', info: ['delete'] } as never), confirm, onDone: done }}/>);
    fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
    fireEvent.click(await screen.findByRole('button', { name: 'אישור מחיקה' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'controlled delete failure');
    expect(done).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'אישור מחיקה' }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledTimes(2);
});
it('carryover failure preserves selection then successful retry clears it', async () => {
    const approve = vi.spyOn(expense, 'approveCarryOver').mockRejectedValueOnce(new Error('controlled carryover failure')).mockResolvedValueOnce([]);
    const done = vi.fn();
    const hook = renderHook(() => useCarryOver(1, [42], done));
    act(() => hook.result.current.selectAll());
    await act(async () => hook.result.current.approve());
    expect(hook.result.current.errors).toEqual(['controlled carryover failure']);
    expect(hook.result.current.selected).toEqual([42]);
    expect(hook.result.current.saving).toBe(false);
    expect(done).not.toHaveBeenCalled();
    await act(async () => hook.result.current.approve());
    expect(approve).toHaveBeenCalledTimes(2);
    expect(approve).toHaveBeenLastCalledWith({ seasonId: 1, sourceIds: [42] });
    expect(hook.result.current.selected).toEqual([]);
    expect(done).toHaveBeenCalledTimes(1);
});
it('closing failure preserves selection then successful retry clears it', async () => {
    vi.spyOn(closing, 'fetchClosingProposal').mockResolvedValue({ items: [] } as never);
    const approve = vi.spyOn(closing, 'approveClosing').mockRejectedValueOnce(new Error('controlled closing failure')).mockResolvedValueOnce({ id: 8 } as never);
    const hook = renderHook(() => useClosing(1));
    await waitFor(() => expect(hook.result.current.proposal).toBeTruthy());
    act(() => hook.result.current.toggle(42));
    await act(async () => hook.result.current.approve());
    expect(hook.result.current.errors).toEqual(['controlled closing failure']);
    expect(hook.result.current.selected).toEqual([42]);
    expect(hook.result.current.saving).toBe(false);
    expect(hook.result.current.result).toBeNull();
    await act(async () => hook.result.current.approve());
    expect(approve).toHaveBeenCalledTimes(2);
    expect(approve).toHaveBeenLastCalledWith({ seasonId: 1, boxIds: [42] });
    expect(hook.result.current.selected).toEqual([]);
    expect(hook.result.current.result).toEqual({ id: 8 });
});
it('season failure preserves form and successful retry runs once', async () => {
    const create = vi.spyOn(seasons, 'createSeasonWithCategory').mockRejectedValueOnce(new Error('controlled season failure')).mockResolvedValueOnce({ id: 8 } as never);
    const done = vi.fn();
    const hook = renderHook(() => useNewSeasonForm(done));
    const event = { preventDefault() { } } as never;
    act(() => { hook.result.current.setField('category', 'QA'); hook.result.current.setField('year', '2026'); hook.result.current.setField('startDate', '2026-01-01'); hook.result.current.setField('endDate', '2026-12-31'); });
    await act(async () => hook.result.current.submit(event));
    expect(hook.result.current.errors).toEqual(['controlled season failure']);
    expect(hook.result.current.values.category).toBe('QA');
    expect(hook.result.current.saving).toBe(false);
    expect(done).not.toHaveBeenCalled();
    await act(async () => hook.result.current.submit(event));
    expect(create).toHaveBeenCalledTimes(2);
    expect(done).toHaveBeenCalledOnce();
    expect(done).toHaveBeenCalledWith({ id: 8 });
});
for (const archiveResult of [true, false])
    for (const kind of ['product', 'supplier', 'customer'])
        it(`${kind} ${archiveResult ? 'archive' : 'delete'} immediately refreshes list and removes stale active row`, async () => {
            let archived = false;
            let listReads = 0;
            const row = kind === 'product' ? { id: 1, name: 'QA archive', basePrice: 1, supplierName: 'supplier' } : kind === 'supplier' ? { supplierId: 1, supplierName: 'QA archive', soldAmount: 0, owedAmount: 0, paidAmount: 0, balance: 0, profit: 0 } : { id: 1, name: 'QA archive', balance: 0 };
            globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
                const path = String(url);
                if (init?.method === 'DELETE') {
                    archived = true;
                    return new Response(JSON.stringify({ archived: archiveResult }));
                }
                if (path.includes('delete-preview'))
                    return new Response(JSON.stringify({ action: archiveResult ? 'archive' : 'delete', info: ['archive QA'] }));
                if (path.includes('buyers'))
                    return new Response(JSON.stringify({ buyers: [], totalQuantity: 0, totalAmount: 0 }));
                if (path.includes('account'))
                    return new Response(JSON.stringify({ balance: 0, ordersTotal: 0, paid: 0, season: { waitingDeliveryTotal: 0, deliveredTotal: 0, total: 0 }, seasons: [] }));
                listReads++;
                return new Response(JSON.stringify(archived ? [] : [row]));
            }) as typeof fetch;
            const season = { id: 1, name: 'QA' } as never;
            render(<MemoryRouter>{kind === 'product' ? <ProductsPage season={season}/> : kind === 'supplier' ? <SuppliersPage /> : <CustomersPage season={season}/>}</MemoryRouter>);
            if (kind === 'supplier')
                fireEvent.click((await screen.findAllByText('QA archive', { exact: true }))[0]);
            else
                fireEvent.click((await screen.findAllByRole('button', { name: 'פרטים ועריכה' }))[0]);
            fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
            fireEvent.click(await screen.findByRole('button', { name: archiveResult ? 'אישור - העברה לארכיון' : 'אישור מחיקה' }));
            await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
            await waitFor(() => expect(screen.queryByText('QA archive', { exact: true })).toBeNull());
            expect(listReads).toBeGreaterThan(1);
        });

describe('delete lifecycle under connection drops', () => {
    const setup = () => {
        const preview = vi.fn(async () => ({ action: 'delete', info: ['x'] } as never));
        const confirm = vi.fn(async () => ({ archived: false } as never));
        const onDone = vi.fn();
        render(<><NoticeHost /><EntityDetailsFlow title="record" onClose={() => { }} view={<div>record</div>} deleteFlow={{ entityName: 'record', preview, confirm, onDone }} /></>);
        return { preview, confirm, onDone };
    };
    const openConfirm = async () => {
        fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
        return screen.findByRole('button', { name: 'אישור מחיקה' });
    };
    it('connection drop shows no false success and a checked retry: probe finds it deleted, delete never re-sent', async () => {
        const { preview, confirm, onDone } = setup();
        confirm.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const button = await openConfirm();
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק'));
        expect(onDone).not.toHaveBeenCalled();
        preview.mockRejectedValueOnce(new ApiError('לא נמצא', [], 404));
        fireEvent.click(button);
        await waitFor(() => expect(onDone).toHaveBeenCalledWith({ archived: false }));
        expect(confirm).toHaveBeenCalledTimes(1);
    });
    it('connection drop then retry: probe finds the record, delete is NOT re-sent until a fresh explicit confirmation of the current preview', async () => {
        const { preview, confirm, onDone } = setup();
        confirm.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ archived: true } as never);
        const button = await openConfirm();
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק'));
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('עדיין קיימת'));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(onDone).not.toHaveBeenCalled();
        expect(preview).toHaveBeenCalledTimes(2);
        fireEvent.click(button);
        await waitFor(() => expect(onDone).toHaveBeenCalledWith({ archived: true }));
        expect(confirm).toHaveBeenCalledTimes(2);
    });
    it('a 404 on confirm means the record is no longer available: recovered without claiming who removed it', async () => {
        const { confirm, onDone } = setup();
        confirm.mockRejectedValueOnce(new ApiError('הלקוח לא נמצא', [], 404));
        fireEvent.click(await openConfirm());
        await waitFor(() => expect(onDone).toHaveBeenCalledWith({ archived: false }));
        expect(screen.queryByRole('alert')).toBeNull();
    });
    it('a proxy 502 after a possible commit is uncertain, not a definitive failure: retry checks status first', async () => {
        const { preview, confirm, onDone } = setup();
        confirm.mockRejectedValueOnce(new ApiError('שגיאה בשמירה', [], 502));
        const button = await openConfirm();
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק'));
        expect(onDone).not.toHaveBeenCalled();
        preview.mockRejectedValueOnce(new ApiError('לא נמצא', [], 404));
        fireEvent.click(button);
        await waitFor(() => expect(onDone).toHaveBeenCalledWith({ archived: false }));
        expect(confirm).toHaveBeenCalledTimes(1);
    });
    it('still offline on the retry check: status stays unknown, nothing is re-sent', async () => {
        const { preview, confirm, onDone } = setup();
        confirm.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        const button = await openConfirm();
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק'));
        preview.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        fireEvent.click(button);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור עדיין לא חזר'));
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(onDone).not.toHaveBeenCalled();
    });
    it('order cancel under a connection drop: no false success, probe decides, local status update', async () => {
        const row = { id: 5, groupId: 'g1', createdAt: '2026-11-17T00:00:00', customerName: 'דוד', productName: 'עגבניה', mode: 'preorder', status: 'active', pickedUp: false, quantity: 2, unitPrice: 10, lineTotal: 20 };
        let deletes = 0;
        globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
            if (init?.method === 'DELETE') { deletes++; if (deletes === 1) throw new TypeError('Failed to fetch'); return new Response(null, { status: 204 }); }
            if (String(url).includes('/api/sales')) return new Response(JSON.stringify([deletes >= 2 ? { ...row, status: 'cancelled', cancelledAt: '2026-11-17T01:00:00' } : row]));
            return new Response('{}');
        }) as typeof fetch;
        render(<MemoryRouter><NoticeHost /><OrdersPage season={{ id: 1, name: 'QA' } as never} /></MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'בטל הזמנה' }));
        const confirmButton = await screen.findByRole('button', { name: 'אישור ביטול' });
        fireEvent.click(confirmButton);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק באמצע הביטול'));
        expect(screen.queryByText('מבוטלות')).toBeNull();
        fireEvent.click(confirmButton);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('ההזמנה עדיין פעילה'));
        expect(deletes).toBe(1);
        fireEvent.click(confirmButton);
        await waitFor(() => expect(screen.getByText('מבוטלות')).toBeTruthy());
        expect(deletes).toBe(2);
    });
    it('order cancel recovered when the probe shows it already cancelled: delete never re-sent', async () => {
        const row = { id: 5, groupId: 'g1', createdAt: '2026-11-17T00:00:00', customerName: 'דוד', productName: 'עגבניה', mode: 'preorder', status: 'active', pickedUp: false, quantity: 2, unitPrice: 10, lineTotal: 20 };
        let deletes = 0;
        let reads = 0;
        globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
            if (init?.method === 'DELETE') { deletes++; throw new TypeError('Failed to fetch'); }
            if (String(url).includes('/api/sales')) { reads++; return new Response(JSON.stringify([reads > 1 ? { ...row, status: 'cancelled', cancelledAt: '2026-11-17T01:00:00' } : row])); }
            return new Response('{}');
        }) as typeof fetch;
        render(<MemoryRouter><NoticeHost /><OrdersPage season={{ id: 1, name: 'QA' } as never} /></MemoryRouter>);
        fireEvent.click(await screen.findByRole('button', { name: 'בטל הזמנה' }));
        const confirmButton = await screen.findByRole('button', { name: 'אישור ביטול' });
        fireEvent.click(confirmButton);
        await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('החיבור נותק באמצע הביטול'));
        fireEvent.click(confirmButton);
        await waitFor(() => expect(screen.getByText('מבוטלות')).toBeTruthy());
        expect(deletes).toBe(1);
    });
    it('customer row is removed locally after a confirmed delete even when the list reload fails', async () => {
        let listReads = 0;
        const row = { id: 1, name: 'QA offline', balance: 0 };
        globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
            const path = String(url);
            if (init?.method === 'DELETE') return new Response(JSON.stringify({ archived: false }));
            if (path.includes('delete-preview')) return new Response(JSON.stringify({ action: 'delete', info: ['x'] }));
            if (path.includes('account')) return new Response(JSON.stringify({ balance: 0, ordersTotal: 0, paid: 0, season: { waitingDeliveryTotal: 0, deliveredTotal: 0, total: 0 }, seasons: [] }));
            listReads++;
            if (listReads > 1) return new Response('x', { status: 500 });
            return new Response(JSON.stringify([row]));
        }) as typeof fetch;
        render(<MemoryRouter><CustomersPage season={{ id: 1, name: 'QA' } as never} /></MemoryRouter>);
        fireEvent.click((await screen.findAllByRole('button', { name: 'פרטים ועריכה' }))[0]);
        fireEvent.click(screen.getByRole('button', { name: 'מחיקה' }));
        fireEvent.click(await screen.findByRole('button', { name: 'אישור מחיקה' }));
        await waitFor(() => expect(screen.queryByText('QA offline', { exact: true })).toBeNull());
        expect(await screen.findByText(/הרשימה לא התרעננה/)).toBeTruthy();
    });
});
