import * as backup from './Helpers/Export/Export.helpers';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Workspace } from './app';

const season = { id: 1, categoryId: 1, year: 2026, name: 'ארבעת המינים 2026', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };

function mount(path: string) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL) =>
    new Response(JSON.stringify(String(url).includes('seasons') ? [season] : []))) as unknown as typeof fetch;
  render(<MemoryRouter initialEntries={[path]}><Workspace user={{ id: 1, email: 'a@test.local' }} onSignOut={() => undefined} /></MemoryRouter>);
}

describe('App routing', () => {
  beforeEach(() => localStorage.clear());
  it('בלי עונה נבחרת מציג את מסך בחירת העונה', async () => {
    mount('/');
    expect(await screen.findByText('בחירת עונה')).toBeTruthy();
    expect(await screen.findByRole('combobox')).toBeTruthy();
  });
  it('עם עונה שמורה כתובת הבית מובילה למלאי של העונה', async () => {
    localStorage.setItem('seasonal-manager.season', JSON.stringify(season));
    mount('/');
    expect(await screen.findByText('מלאי - ארבעת המינים 2026')).toBeTruthy();
  });
  it('עונה שמורה שלא קיימת אצל המשתמש מתנקה ומוצג מסך בחירת עונה', async () => {
    localStorage.setItem('seasonal-manager.season', JSON.stringify({ ...season, id: 999, name: 'ארבעת המינים 2025' }));
    mount('/');
    expect(await screen.findByText('בחירת עונה')).toBeTruthy();
    expect(screen.queryByText('ארבעת המינים 2025')).toBeNull();
    expect(localStorage.getItem('seasonal-manager.season')).toBeNull();
  });
});


it('backup ignores duplicate taps while pending and recovers after failure',async()=>{
 localStorage.setItem('seasonal-manager.season',JSON.stringify(season));
 let reject!: (error:Error)=>void;
 const download=vi.spyOn(backup,'downloadBackup').mockImplementationOnce(()=>new Promise<void>((_,r)=>{reject=r;})).mockResolvedValueOnce(undefined);
 mount('/');const button=await screen.findByRole('button',{name:'גיבוי'});
 act(()=>{button.dispatchEvent(new MouseEvent('click',{bubbles:true}));button.dispatchEvent(new MouseEvent('click',{bubbles:true}));});expect(download).toHaveBeenCalledTimes(1);expect(button).toHaveProperty('disabled',true);
 await act(async()=>reject(new Error('controlled backup failure')));expect(await screen.findByRole('alert')).toHaveProperty('textContent','controlled backup failure');expect(screen.getByRole('button',{name:'גיבוי'})).toHaveProperty('disabled',false);
 fireEvent.click(screen.getByRole('button',{name:'גיבוי'}));await waitFor(()=>expect(screen.getByRole('status').textContent).toBe('הגיבוי הורד'));expect(download).toHaveBeenCalledTimes(2);download.mockRestore();localStorage.clear();
});

it('personal area opens before season selection and closes with Escape', async()=>{mount('/');fireEvent.click(await screen.findByRole('button',{name:'אזור אישי'}));expect(screen.getByRole('dialog',{name:'אזור אישי'})).toBeTruthy();expect(screen.getByLabelText('שם')).toHaveProperty('value','');fireEvent.keyDown(document,{key:'Escape'});expect(screen.queryByRole('dialog')).toBeNull();});
