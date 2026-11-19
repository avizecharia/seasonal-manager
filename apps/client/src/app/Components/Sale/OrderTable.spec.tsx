import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrderStatus, SaleGroupRow, SaleMode } from '@seasonal-manager/shared-types';
import { MemoryRouter } from 'react-router-dom';
import { OrderTable } from './OrderTable';
import { orderGroupStatus } from '../../Helpers/Sale/Sale.helpers';

const order: SaleGroupRow = {
  groupId: '1:pre_order:2026-09-21T10:00:00.000Z', id: 5, createdAt: Date.parse('2026-09-21T10:00:00.000Z'), customerName: 'מזמין', mode: SaleMode.PreOrder,
  status: OrderStatus.Active, pickedUp: false, quantity: 3, total: 135, notes: null,
  items: [{ productName: 'לולב', gradeLabel: 'מהודר', quantity: 3, unitPrice: 45, lineTotal: 135 }],
};
const handlers = () => ({ onPickedUp: vi.fn(), onActivate: vi.fn(), onCancelRequest: vi.fn() });

describe('orderGroupStatus', () => {
  it('מסווג מכירה מיידית והזמנה שנאספה כבוצעו, טיוטה כטיוטה והזמנה פתוחה כפעילה', () => {
    expect(orderGroupStatus({ ...order, mode: SaleMode.OnSpot, pickedUp: false })).toBe('completed');
    expect(orderGroupStatus({ ...order, pickedUp: true })).toBe('completed');
    expect(orderGroupStatus({ ...order, status: OrderStatus.Draft })).toBe('draft');
    expect(orderGroupStatus(order)).toBe('active');
  });
});

describe('OrderTable', () => {
  it('הזמנה מבוטלת נשארת קריאה ללא עריכה, הפעלה, איסוף או קבלה', () => {
    const cancelled = { ...order, status: OrderStatus.Cancelled, cancelledAt: Date.parse('2026-11-16T21:00:00Z') };
    render(<MemoryRouter><OrderTable orders={[cancelled]} season={{id:1,categoryId:1,year:2026,name:'בדיקה',startDate: Date.parse('2026-01-01T00:00:00Z'),endDate: Date.parse('2026-12-31T00:00:00Z'),active:true}} docHref={() => '/doc'} {...handlers()} /></MemoryRouter>);
    expect(orderGroupStatus(cancelled)).toBe('cancelled');
    expect(screen.getAllByText('מבוטלות').length).toBeGreaterThan(0);
    expect(screen.queryByText('בטל הזמנה')).toBeNull();
    expect(screen.queryByText('סמן כנאסף')).toBeNull();
    expect(screen.queryByText('הפעל')).toBeNull();
    expect(screen.queryByText('הפק קבלה')).toBeNull();
    fireEvent.click(screen.getAllByText('מזמין')[0]);
    expect(screen.getByText(/הסכומים נשמרים להיסטוריה ואינם כלולים בחוב/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'עריכה' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'הוסף הערה' })).toBeNull();
  });

  it('סימון כנאסף שולח את מזהה ההזמנה', async () => {
    const h = handlers();
    render(<OrderTable orders={[order]} {...h} />);
    fireEvent.click(screen.getAllByText('סמן כנאסף')[0]);
    await waitFor(() => expect(h.onPickedUp).toHaveBeenCalledWith(5));
  });

  it('ביטול מבקש אישור ולא מבטל ישירות', () => {
    const h = handlers();
    render(<OrderTable orders={[order]} {...h} />);
    fireEvent.click(screen.getAllByText('בטל הזמנה')[0]);
    expect(h.onCancelRequest).toHaveBeenCalledWith(order);
  });

  it('הזמנה שנאספה מציגה הפק קבלה ובלי כפתורי פעולה', () => {
    render(<MemoryRouter><OrderTable orders={[{ ...order, pickedUp: true }]} docHref={() => '/season/1/orders/g/doc'} {...handlers()} /></MemoryRouter>);
    expect(screen.queryByText('סמן כנאסף')).toBeNull();
    expect(screen.queryByText('בטל הזמנה')).toBeNull();
    expect(screen.getAllByText('הפק קבלה')[0].closest('a')?.getAttribute('href')).toBe('/season/1/orders/g/doc');
  });

  it('לחיצה על שורה פותחת פירוט מוצרים', () => {
    render(<OrderTable orders={[order]} {...handlers()} />);
    expect(screen.queryByText(/לולב מהודר/)).toBeNull();
    fireEvent.click(screen.getAllByText('מזמין')[0]);
    expect(screen.getAllByText(/לולב מהודר — 3 יח' ×/).length).toBeGreaterThan(0);
  });
});
