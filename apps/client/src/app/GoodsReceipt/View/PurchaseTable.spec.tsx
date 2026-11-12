import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GoodsType, PurchaseRow } from '@seasonal-manager/shared-types';
import { PurchaseTable } from './PurchaseTable';

const purchase: PurchaseRow = {
  id: 9,
  receivedAt: '2026-09-21',
  supplierName: 'ספק דוגמה',
  type: GoodsType.Regular,
  boxCount: 3,
  itemCount: 30,
  cost: 300,
  items: [
    { productName: 'מוצר א', gradeLabel: 'א', boxCount: 2, itemCount: 20 },
    { productName: 'מוצר ב', boxCount: 1, itemCount: 10 },
  ],
};

describe('PurchaseTable', () => {
  it('מציג קבלה עם פרטים כלליים, ובלחיצה נפתח פירוט המוצרים', () => {
    render(<PurchaseTable purchases={[purchase]} />);
    expect(screen.getAllByText('ספק דוגמה').length).toBeGreaterThan(0);
    expect(screen.queryByText(/מוצר א/)).toBeNull();

    fireEvent.click(screen.getAllByText('ספק דוגמה')[0]);
    expect(screen.getAllByText(/מוצר א א — 2 קרטונים, 20 יח'/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/מוצר ב — 1 קרטונים, 10 יח'/).length).toBeGreaterThan(0);
  });
});
