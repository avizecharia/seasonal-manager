import { Fragment, ReactNode, useRef } from 'react';
import { Column } from './types';
import { useVirtualRows } from '../../hooks/UseVirtualRows';
import { VirtualList } from '../VirtualList';

export function cell<T>(c: Column<T>, row: T): ReactNode {
  const v = c.render(row);
  if (c.truncate && typeof v === 'string' && v.length > c.truncate) return <span title={v}>{v.slice(0, c.truncate)}…</span>;
  return v;
}
interface BodyProps<T> { columns: Column<T>[]; rows: T[]; rowKey: (row:T)=>string|number; onRowClick?: (row:T)=>void; }
export function TableBody<T>({columns,rows,rowKey,onRowClick}:BodyProps<T>) {
  const root = useRef<HTMLTableSectionElement>(null);
  const windowed = useVirtualRows(rows,rowKey,root);
  const spacer = (height:number) => height > 0 && <tr aria-hidden="true"><td colSpan={columns.length} style={{height,padding:0,border:0}} /></tr>;
  return <tbody ref={root} onBlurCapture={windowed.onBlur} data-virtual-total={rows.length}>
    {windowed.entries.map(({index,before}) => { const row=rows[index]; return <Fragment key={rowKey(row)}>
      {spacer(before)}
      <tr data-virtual-index={index} ref={windowed.measureRef(index)} onFocusCapture={()=>windowed.onFocus(rowKey(row))} onClick={onRowClick && (()=>onRowClick(row))} className={onRowClick?'clickable':undefined}>
        {columns.map(c=><td key={c.key}>{cell(c,row)}</td>)}
      </tr>
    </Fragment>; })}{spacer(windowed.after)}
  </tbody>;
}
export function CardList<T>({columns,rows,rowKey,onRowClick}:BodyProps<T>) {
  const primary=columns.find(c=>c.primary)??columns[0], badge=columns.find(c=>c.badge), rest=columns.filter(c=>c!==primary&&c!==badge);
  return <div data-testid="card-list"><VirtualList rows={rows} rowKey={rowKey} className="cards" estimate={220}>{r=><div className="card" onClick={onRowClick&&(()=>onRowClick(r))}>
    <div className="top"><span>{cell(primary,r)}</span>{badge&&badge.render(r)}</div>
    {rest.map(c=><div className="row" key={c.key}><span>{c.header}</span><span>{cell(c,r)}</span></div>)}
  </div>}</VirtualList></div>;
}
