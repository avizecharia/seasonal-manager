import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { InventoryPage } from './InventoryPage';
import { CustomerForm } from '../../Partners/Customer/View/CustomerForm';
import { useAsync } from '@seasonal-manager/client-utils';

const season = { id: 1, categoryId: 1, year: 2026, name: 'בדיקה', startDate: Date.parse('2026-09-01T00:00:00Z'), endDate: Date.parse('2026-10-10T00:00:00Z'), active: true };
function deferred<T>() { let resolve!: (value:T)=>void; const promise=new Promise<T>(r=>{resolve=r;}); return {promise,resolve}; }
function AsyncProbe({id,loads}:{id:number;loads:Map<number,ReturnType<typeof deferred<string>>>}) {
  const {data,error}=useAsync(()=>loads.get(id)!.promise,[id]);
  return <div>{error?'error':data??'loading'}</div>;
}
describe('Stage2 controlled slow-response and race QA',()=>{
 it('double submit while the create request is pending sends exactly once and disables save',async()=>{
  const pending=deferred<Response>(); const saved=vi.fn();
  const fetcher=vi.spyOn(globalThis,'fetch').mockReturnValue(pending.promise);
  render(<CustomerForm onCreated={saved}/>);
  fireEvent.change(screen.getByLabelText('שם'),{target:{value:'בדיקת שמירה'}});
  const button=screen.getByRole('button',{name:'הוסף לקוח'});
  const form=button.closest('form')!;
  fireEvent.submit(form); fireEvent.submit(form); fireEvent.click(button);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button',{name:'שומר...'})).toHaveProperty('disabled',true);
  await act(async()=>pending.resolve(new Response(JSON.stringify({id:99,name:'בדיקת שמירה'}),{status:201})));
  await waitFor(()=>expect(saved).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button',{name:'הוסף לקוח'})).toHaveProperty('disabled',false);
  fetcher.mockRestore();
 });
 it('fast dependency navigation ignores a slow old response arriving after the new response',async()=>{
  const old=deferred<string>(),current=deferred<string>(); const loads=new Map([[1,old],[2,current]]);
  const view=render(<AsyncProbe id={1} loads={loads}/>);
  expect(screen.getByText('loading')).toBeTruthy();
  view.rerender(<AsyncProbe id={2} loads={loads}/>);
  await act(async()=>current.resolve('new season'));
  expect(screen.getByText('new season')).toBeTruthy();
  await act(async()=>old.resolve('stale season'));
  expect(screen.queryByText('stale season')).toBeNull();
  expect(screen.getByText('new season')).toBeTruthy();
 });
 it('inventory waits for carton request before showing a summary group',async()=>{
  const boxes=deferred<Response>();
  vi.spyOn(globalThis,'fetch').mockImplementation((url)=>String(url).includes('availability') ? Promise.resolve(new Response(JSON.stringify([{productId:1,productName:'מוצר איטי',supplierName:'ספק',physical:10,reserved:0,available:10}]))) : boxes.promise);
  render(<InventoryPage season={season}/>);
  await act(async()=>{await Promise.resolve();});
  expect(screen.getByText('טוען...')).toBeTruthy();
  expect(screen.queryByText('כל הקרטונים בקבוצה זו תפוסים או נמכרו')).toBeNull();
  await act(async()=>boxes.resolve(new Response('[]')));
  vi.restoreAllMocks();
 });
});
