import { render, screen } from '@testing-library/react';
import { GoodsType, InventoryRow } from '@seasonal-manager/shared-types';
import { InventoryView } from './InventoryTable';

const rows: InventoryRow[] = [
  { boxId: 1, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, unitPrice: 120, goodsType: GoodsType.Consignment, supplierName: 'ספק א' },
  { boxId: 2, productName: 'אתרוג', gradeLabel: 'מהודר', itemCount: 12, unitPrice: 120, goodsType: GoodsType.Consignment, supplierName: 'ספק א' },
];

describe('InventoryView', () => {
  it('מקבץ קרטונים זהים ומציג קרטונים ויחידות', () => {
    render(<InventoryView rows={rows} />);
    expect(screen.getAllByText('קונסיגנציה').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ספק א').length).toBeGreaterThan(0);
    expect(screen.getAllByText('קרטונים').length).toBeGreaterThan(0);
    expect(screen.getAllByText('יחידות').length).toBeGreaterThan(0);
    expect(screen.getAllByText('2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('24').length).toBeGreaterThan(0);
  });
  it('מציג הודעה כשאין מלאי', () => {
    render(<InventoryView rows={[]} />);
    expect(screen.getByText('אין מלאי בעונה הזו')).toBeTruthy();
  });
});
