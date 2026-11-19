import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect } from 'vitest';
import { PurchasesPage } from './PurchasesPage';

const season = { id: 1, categoryId: 1, year: 2026, name: 'עונת בדיקה', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };

it('shows the list first, opens a modal, closes it on save and announces success', async () => {
  let saved = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method === 'POST') { saved = true; return new Response('{"id":9}', { status: 201 }); }
    const u = String(url);
    const data = u.includes('suppliers') ? [{ id: 1, name: 'ספק בדיקה' }] : u.includes('products') ? [{ id: 3, name: 'אתרוג', supplierId: 1, basePrice: 10 }] : saved ? [{ id: 9, supplierName: 'ספק בדיקה', type: 'regular', status: 'active', lines: [] }] : [];
    return new Response(JSON.stringify(data));
  });
  render(<MemoryRouter><PurchasesPage season={season} /></MemoryRouter>);
  expect(screen.queryByRole('dialog')).toBeNull();
  await screen.findAllByText('אין רכישות בעונה הזו');
  fireEvent.click(screen.getByRole('button', { name: '+ רכישה חדשה' }));
  expect(screen.getByRole('dialog', { name: 'רכישה חדשה' })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'קנייה רגילה' }).getAttribute('aria-checked')).toBe('true');
  expect(screen.getByRole('radio', { name: 'פעילה' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.focus(screen.getByLabelText('ספק'));
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'ספק בדיקה' }));
  fireEvent.focus(screen.getByLabelText('מוצר בשורה 1'));
  fireEvent.mouseDown(await screen.findByRole('option', { name: 'אתרוג' }));
  fireEvent.change(screen.getByLabelText('מספר קרטונים בשורה 1'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('יחידות בקרטון בשורה 1'), { target: { value: '5' } });
  fireEvent.change(screen.getByLabelText('עלות יחידה בשורה 1'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'שמור רכישה' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('status').textContent).toContain('הרכישה נשמרה בהצלחה');
  await waitFor(() => expect(screen.getAllByText('ספק בדיקה').length).toBeGreaterThan(0));
});
