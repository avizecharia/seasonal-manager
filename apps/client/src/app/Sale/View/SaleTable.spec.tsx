import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SaleMode, SaleRow } from '@seasonal-manager/shared-types';
import { SaleTable } from './SaleTable';

const sale: SaleRow = {
  id: 1, createdAt: '2026-09-21T10:00:00.000Z', customerName: 'דוד לוי', productName: 'אתרוג', gradeLabel: 'מהודר',
  mode: SaleMode.OnSpot, pickedUp: false, quantity: 2, unitPrice: 120, lineTotal: 240,
};

describe('SaleTable', () => {
  it('מציג לקוח, מוצר וסוג מכירה בעברית', () => {
    render(<SaleTable sales={[sale]} />);
    expect(screen.getAllByText('דוד לוי').length).toBeGreaterThan(0);
    expect(screen.getAllByText('אתרוג מהודר').length).toBeGreaterThan(0);
    expect(screen.getAllByText('במקום').length).toBeGreaterThan(0);
  });

  it('מציג הודעה כשאין מכירות', () => {
    render(<SaleTable sales={[]} />);
    expect(screen.getAllByText('עדיין אין מכירות בעונה הזו').length).toBeGreaterThan(0);
  });
});
