import { render, screen } from '@testing-library/react';
import { AvailabilityView } from './AvailabilityTable';

describe('AvailabilityView', () => {
  it('מציג מלאי פיזי, תפוס וזמין לכל מוצר', () => {
    render(<AvailabilityView rows={[{ productName: 'אתרוג', physical: 44, reserved: 8, available: 36 }]} />);
    expect(screen.getAllByText('אתרוג').length).toBeGreaterThan(0);
    expect(screen.getAllByText('44').length).toBeGreaterThan(0);
    expect(screen.getAllByText('8').length).toBeGreaterThan(0);
    expect(screen.getAllByText('36').length).toBeGreaterThan(0);
  });
  it('מציג הודעה כשאין מלאי', () => {
    render(<AvailabilityView rows={[]} />);
    expect(screen.getByText('אין מלאי בעונה הזו')).toBeTruthy();
  });
});
