import { render, screen } from '@testing-library/react';
import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { inventoryDisplayRows } from '../../Helpers/Inventory/InventoryDisplay.helpers';
import { InventoryView } from './InventoryTable';

const rows: InventoryRow[] = [
  { boxId: 1, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, unitPrice: 120, goodsType: GoodsType.Consignment, supplierName: 'ספק א' },
  { boxId: 2, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, unitPrice: 120, goodsType: GoodsType.Consignment, supplierName: 'ספק א' },
];

describe('InventoryView', () => {
  it('מקבץ קרטונים זהים ומציג קרטונים ויחידות', () => {
    render(<InventoryView rows={inventoryDisplayRows([{ productName: 'אתרוג', gradeLabel: 'מהודר', supplierName: 'ספק א', physical: 36, reserved: 12, available: 24 }], rows)} />);
    expect(screen.getAllByText('קונסיגנציה').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ספק א').length).toBeGreaterThan(0);
    expect(screen.getByText('2 קרטונים × 12 יח׳')).toBeTruthy();
    expect(screen.getByText('24')).toBeTruthy();
    expect(screen.getByText('36')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getAllByText('אתרוג - מהודר')).toHaveLength(1);
    expect(screen.getAllByText('ספק א')).toHaveLength(1);
  });
  it('renders one mobile card with stock and mixed carton details, no desktop twin', () => {
    const previous = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true, writable: true });
    try {
      const { container } = render(<InventoryView rows={inventoryDisplayRows([{ productId: 1, productName: 'בדיקה', supplierName: 'ספק', physical: 1000, reserved: 0, available: 1000 }], [{ boxId: 1, productId: 1, productName: 'בדיקה', supplierName: 'ספק', itemCount: 100, unitPrice: 1, goodsType: GoodsType.Regular }])} />);
      expect(container.querySelectorAll('.card')).toHaveLength(1);
      expect(container.querySelector('table')).toBeNull();
      expect(screen.getAllByText('בדיקה')).toHaveLength(1);
      expect(screen.getAllByText('ספק')).toHaveLength(2); // label plus value, not a second product card
      expect(screen.getByText('1 קרטונים × 100 יח׳')).toBeTruthy();
      expect(screen.getByText('מלאי פיזי')).toBeTruthy();
      expect(screen.getByText('תפוס (הזמנות)')).toBeTruthy();
      expect(screen.getByText('זמין')).toBeTruthy();
    } finally {
      window.innerWidth = previous;
    }
  });
  it('מציג הודעה כשאין מלאי', () => {
    render(<InventoryView rows={[]} />);
    expect(screen.getByText('אין מלאי בעונה הזו')).toBeTruthy();
  });
});
