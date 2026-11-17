import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DataTable, Filterable, VirtualList } from '@seasonal-manager/client-utils';
import { InventoryPage } from '../../Inventory/View/InventoryPage';
import { useState } from 'react';

const rows = Array.from({length:2000},(_,id)=>({id,name:`item-${id}`,qty:2000-id}));
const columns = [{key:'name',header:'Name',primary:true,render:(r:typeof rows[number])=>r.name}, {key:'qty',header:'Quantity',sortValue:(r:typeof rows[number])=>r.qty,render:(r:typeof rows[number])=><button>{r.qty}</button>}];
const mounted = () => document.querySelectorAll('[data-virtual-index]');
beforeEach(()=>{ Object.defineProperty(window,'innerWidth',{value:1024,writable:true});Object.defineProperty(window,'innerHeight',{value:600,writable:true});Object.defineProperty(window,'scrollY',{value:0,writable:true}); vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>{cb(0);return 0;});vi.stubGlobal('cancelAnimationFrame',vi.fn()); });
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function scroll(y:number){act(()=>{window.scrollY=y;window.dispatchEvent(new Event('scroll'));});}

describe('shared windowed rendering',()=>{
 it('mounts bounded desktop rows once and sorts whole dataset before slicing',()=>{
  render(<DataTable rows={rows} columns={columns} rowKey={r=>r.id} emptyText="empty"/>);
  expect(mounted().length).toBeLessThan(20);expect(document.querySelector('.cards')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Quantity'}));
  expect(document.querySelector('tbody tr[data-virtual-index]')?.textContent).toContain('item-1999');
 });
 it('filters beyond initial window before slicing, then reopens all data',()=>{
  render(<Filterable rows={rows} fields={[{key:'name',kind:'text',label:'Search',text:r=>r.name}]}>{filtered=><DataTable rows={filtered} columns={columns} rowKey={r=>r.id} emptyText="empty"/>}</Filterable>);
  fireEvent.click(screen.getByRole('button',{name:'הצגת אפשרויות סינון'}));
  fireEvent.change(screen.getByLabelText('Search'),{target:{value:'item-1999'}});
  expect(screen.getByText('item-1999')).toBeTruthy();expect(mounted()).toHaveLength(1);
 });
 it('retains focused action and external modal state while its row leaves window',()=>{
  function Harness(){const [open,setOpen]=useState(false);return <><DataTable rows={rows} columns={columns} rowKey={r=>r.id} emptyText="empty" onRowClick={()=>setOpen(true)}/>{open&&<div role="dialog">open details</div>}</>;}
  render(<Harness/>);const button=screen.getByRole('button',{name:'2000'});act(()=>button.focus());fireEvent.click(button);
  scroll(40000);expect(document.activeElement).toBe(button);expect(screen.getByRole('dialog')).toBeTruthy();expect(mounted().length).toBeLessThan(20);
 });
 it('prints full data and returns to a bounded window',()=>{
  render(<DataTable rows={rows} columns={columns} rowKey={r=>r.id} emptyText="empty"/>);
  act(()=>window.dispatchEvent(new Event('beforeprint')));expect(mounted()).toHaveLength(2000);
  act(()=>window.dispatchEvent(new Event('afterprint')));expect(mounted().length).toBeLessThan(20);
 });
 it('renders mobile only, then desktop only on responsive resize',()=>{
  window.innerWidth=390;render(<DataTable rows={rows} columns={columns} rowKey={r=>r.id} emptyText="empty"/>);
  expect(document.querySelector('table')).toBeNull();expect(mounted().length).toBeLessThan(10);
  act(()=>{window.innerWidth=1024;window.dispatchEvent(new Event('resize'));});
  expect(document.querySelector('table')).toBeTruthy();expect(document.querySelector('.cards')).toBeNull();
 });
 it('windows variable-height presentation units and print covers all',()=>{
  render(<VirtualList rows={rows} rowKey={r=>r.id}>{r=><div style={{height:r.id%2?200:40}}>{r.name}</div>}</VirtualList>);
  expect(mounted().length).toBeLessThan(10);act(()=>window.dispatchEvent(new Event('beforeprint')));expect(mounted()).toHaveLength(2000);
 });
 it('bounds one giant inventory product with2000 distinct carton-detail units',async()=>{
  const boxes=rows.map(r=>({boxId:r.id+1,productId:1,productName:'giant product',supplierName:'supplier',itemCount:r.id+1,goodsType:'regular',unitPrice:1}));
  globalThis.fetch=vi.fn(async(url:RequestInfo|URL)=>new Response(JSON.stringify(String(url).includes('availability')?[{productId:1,productName:'giant product',supplierName:'supplier',physical:2000,reserved:0,available:2000}]:boxes))) as typeof fetch;
  render(<InventoryPage season={{id:1,name:'QA'} as never}/>);
  await waitFor(()=>expect(document.querySelector('tbody')).toBeTruthy());
  expect(document.querySelectorAll('tbody > tr[data-virtual-index]')).toHaveLength(1);
  expect(document.querySelectorAll('.inventory-carton-details [data-virtual-index]').length).toBeLessThan(25);
  expect(document.querySelector('tbody')?.getAttribute('data-virtual-total')).toBe('1');
  expect(document.querySelector('.inventory-carton-details')?.getAttribute('data-virtual-total')).toBe('2000');
 });
});
