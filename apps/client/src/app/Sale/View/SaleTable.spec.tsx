import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SaleMode, SaleGroupRow } from '@seasonal-manager/shared-types';
import { SaleTable } from './SaleTable';

const sale: SaleGroupRow = {
  groupId: '7:on_spot:2026-09-21T10:00:00.000Z',
  createdAt: '2026-09-21T10:00:00.000Z',
  customerName: 'דוד לוי',
  mode: SaleMode.OnSpot,
  pickedUp: false,
  items: [
    { productName: 'אתרוג', gradeLabel: 'מהודר', quantity: 4, unitPrice: 120, lineTotal: 480 },
    { productName: 'לולב', quantity: 2, unitPrice: 30, lineTotal: 60 },
  ],
  quantity: 6,
  total: 540,
};

describe('SaleTable', () => {
  it('מציג עסקה אחת עם כל המוצרים, הכמויות והסכום הכולל', () => {
    render(<SaleTable sales={[sale]} />);
    expect(screen.getAllByText('דוד לוי').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/אתרוג מהודר/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/לולב/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('6').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/540/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('במקום').length).toBeGreaterThan(0);
  });

  it('מציג הודעה כשאין מכירות', () => {
    render(<SaleTable sales={[]} />);
    expect(screen.getAllByText('עדיין אין מכירות בעונה הזו').length).toBeGreaterThan(0);
  });
});
