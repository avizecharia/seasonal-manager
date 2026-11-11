import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SaleMode, SaleRow } from '@seasonal-manager/shared-types';
import { OrderTable } from './OrderTable';

const order: SaleRow = {
  id: 5, createdAt: '2026-09-21T10:00:00.000Z', customerName: 'מזמין', productName: 'לולב', gradeLabel: 'מהודר',
  mode: SaleMode.PreOrder, pickedUp: false, quantity: 3, unitPrice: 45, lineTotal: 135,
};

describe('OrderTable', () => {
  it('הזמנה שלא נאספה מציגה כפתור שמדווח על המזהה שלה', () => {
    const onPickedUp = vi.fn();
    render(<OrderTable orders={[order]} onPickedUp={onPickedUp} onCancel={vi.fn()} />);
    fireEvent.click(screen.getAllByText('סמן כנאסף')[0]);
    expect(onPickedUp).toHaveBeenCalledWith(5);
  });

  it('כפתור ביטול מדווח על מזהה ההזמנה', () => {
    const onCancel = vi.fn();
    render(<OrderTable orders={[order]} onPickedUp={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getAllByText('בטל הזמנה')[0]);
    expect(onCancel).toHaveBeenCalledWith(5);
  });

  it('הזמנה שנאספה מציגה סטטוס ובלי כפתור', () => {
    render(<OrderTable orders={[{ ...order, pickedUp: true }]} onPickedUp={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getAllByText('נאסף').length).toBeGreaterThan(0);
    expect(screen.queryByText('סמן כנאסף')).toBeNull();
    expect(screen.queryByText('בטל הזמנה')).toBeNull();
  });
});
