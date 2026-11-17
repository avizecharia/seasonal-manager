import { fireEvent, render, screen } from '@testing-library/react';
import { InventoryPage } from './InventoryPage';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };

const availability = [
  { productId: 3, productName: 'תפוח', supplierName: 'ספק א', gradeLabel: 'א', physical: 20, reserved: 0, available: 20 },
  { productId: 4, productName: 'תפוח', supplierName: 'ספק ב', gradeLabel: 'ב', speciesLabel: 'זן ב', physical: 5, reserved: 5, available: 0 },
];
const boxes = [
  { boxId: 11, productId: 3, productName: 'תפוח', gradeLabel: 'א', itemCount: 10, unitPrice: 50, goodsType: 'regular', supplierName: 'ספק א' },
  { boxId: 12, productId: 3, productName: 'תפוח', gradeLabel: 'א', itemCount: 10, unitPrice: 50, goodsType: 'regular', supplierName: 'ספק א' },
  { boxId: 13, productId: 4, productName: 'תפוח', gradeLabel: 'ב', speciesLabel: 'זן ב', itemCount: 5, unitPrice: 40, goodsType: 'regular', supplierName: 'ספק ב' },
];

function mockFetch() {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) =>
    new Response(JSON.stringify(String(url).includes('availability') ? availability : boxes)),
  ) as unknown as typeof fetch;
}

function openFilters() {
  fireEvent.click(screen.getByRole('button', { name: 'הצגת אפשרויות סינון' }));
}

function chooseCombo(label: string, option: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value: option } });
  fireEvent.mouseDown(screen.getByRole('option', { name: option }));
}

describe('InventoryPage - תצוגת מלאי מאוחדת', () => {
  it('מציג סיכומי כמויות ופירוט קרטונים יחד, בלי טאבים', async () => {
    mockFetch();
    render(<InventoryPage season={season} />);
    await screen.findAllByText('ספק א');
    // no tabs
    expect(screen.queryByRole('button', { name: 'מלאי מפורט' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'לפי מוצר' })).toBeNull();
    // summary quantities visible for both groups, without any click
    expect(screen.getAllByText(/מלאי פיזי/)).toHaveLength(1);
    expect(screen.getAllByText(/תפוס \(הזמנות\)/)).toHaveLength(1);
    expect(screen.getAllByText('זמין')).toHaveLength(1);
    expect(screen.getAllByText('ספק א').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ספק ב').length).toBeGreaterThan(0);
    // One shared table, two product rows, with no separate summaries
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.getAllByText('ספק א')).toHaveLength(1);
    expect(screen.getAllByText('ספק ב')).toHaveLength(1);
    expect(screen.getAllByRole('row')).toHaveLength(3);
  });

  it('מסננים משולבים מצמצמים קבוצות והפירוט נשאר של הקבוצה המתאימה', async () => {
    mockFetch();
    render(<InventoryPage season={season} />);
    await screen.findAllByText('ספק א');
    openFilters();
    fireEvent.change(screen.getByLabelText('מוצר'), { target: { value: 'תפוח' } });
    chooseCombo('ספק', 'ספק ב');
    chooseCombo('דרגה', 'ב');
    chooseCombo('קטגוריה', 'זן ב');
    // only the matching group remains
    expect(screen.queryAllByText('ספק א')).toHaveLength(0);
    expect(screen.getAllByText('ספק ב').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/מלאי פיזי/)).toHaveLength(1);
    // its carton details are still visible
    expect(screen.getAllByRole('table')).toHaveLength(1);
  });

  it('סינון ללא תוצאות מציג הודעת איפוס', async () => {
    mockFetch();
    render(<InventoryPage season={season} />);
    await screen.findAllByText('ספק א');
    openFilters();
    fireEvent.change(screen.getByLabelText('מוצר'), { target: { value: 'אין כזה מוצר' } });
    expect(await screen.findByText(/לא נמצאו תוצאות לסינון שבחרת/)).toBeTruthy();
  });
});
