import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OrderStatus, SaleMode, SaleRow } from '@seasonal-manager/shared-types';
import { MemoryRouter } from 'react-router-dom';
import { OrderTable } from './OrderTable';

const order: SaleRow = {
  id: 5, groupId: '1:pre_order:2026-09-21T10:00:00.000Z', createdAt: '2026-09-21T10:00:00.000Z', customerName: 'מזמין', productName: 'לולב', gradeLabel: 'מהודר',
  mode: SaleMode.PreOrder, status: OrderStatus.Active, pickedUp: false, quantity: 3, unitPrice: 45, lineTotal: 135,
};

describe('OrderTable', () => {
  it('הזמנה שלא נאספה מציגה כפתור שמדווח על המזהה שלה', () => {
    const onPickedUp = vi.fn();
    render(<OrderTable orders={[order]} onPickedUp={onPickedUp} onActivate={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getAllByText('סמן כנאסף')[0]);
    expect(onPickedUp).toHaveBeenCalledWith(5);
  });

  it('כפתור ביטול מדווח על מזהה ההזמנה', () => {
    const onCancel = vi.fn();
    render(<OrderTable orders={[order]} onPickedUp={vi.fn()} onActivate={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getAllByText('בטל הזמנה')[0]);
    expect(onCancel).toHaveBeenCalledWith(5);
  });

  it('הזמנה שנאספה מציגה סטטוס וקישור הפק קבלה, ובלי כפתור', () => {
    render(<MemoryRouter><OrderTable orders={[{ ...order, pickedUp: true }]} docHref={() => '/season/1/orders/g/doc'} onPickedUp={vi.fn()} onActivate={vi.fn()} onCancel={vi.fn()} /></MemoryRouter>);
    expect(screen.getAllByText('נאסף').length).toBeGreaterThan(0);
    expect(screen.queryByText('סמן כנאסף')).toBeNull();
    expect(screen.queryByText('בטל הזמנה')).toBeNull();
    expect(screen.getAllByText('הפק קבלה')[0].closest('a')?.getAttribute('href')).toBe('/season/1/orders/g/doc');
  });

  it('שורת הזמנה מציגה פרטים כלליים, ובלחיצה נפתח פירוט המוצר', () => {
    render(<OrderTable orders={[order]} onPickedUp={vi.fn()} onActivate={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByText(/לולב מהודר/)).toBeNull();
    fireEvent.click(screen.getAllByText('מזמין')[0]);
    expect(screen.getAllByText(/לולב מהודר — 3 יח' ×/).length).toBeGreaterThan(0);
  });

  it('טיוטה מציגה תג טיוטה וכפתור הפעלה שמדווח על המזהה', () => {
    const onActivate = vi.fn();
    render(<OrderTable orders={[{ ...order, status: OrderStatus.Draft }]} onPickedUp={vi.fn()} onActivate={onActivate} onCancel={vi.fn()} />);
    expect(screen.getAllByText('טיוטה').length).toBeGreaterThan(0);
    expect(screen.queryByText('סמן כנאסף')).toBeNull();
    fireEvent.click(screen.getAllByText('הפעל')[0]);
    expect(onActivate).toHaveBeenCalledWith(5);
  });
});

