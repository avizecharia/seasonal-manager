import { Fragment, ReactNode, useRef } from 'react';
import { useVirtualRows } from '../hooks/UseVirtualRows';

export function VirtualList<T>({ rows, rowKey, children, className, estimate = 220 }: { rows: T[]; rowKey: (row: T) => string | number; children: (row: T, index: number) => ReactNode; className?: string; estimate?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const windowed = useVirtualRows(rows, rowKey, root, estimate);
  return <div ref={root} className={className} onBlurCapture={windowed.onBlur} data-virtual-total={rows.length}>
    {windowed.entries.map(({index,before}) => <Fragment key={rowKey(rows[index])}>
      {before > 0 && <div aria-hidden="true" style={{height:before}} />}
      <div ref={windowed.measureRef(index)} data-virtual-index={index} style={{display:"flow-root"}} onFocusCapture={() => windowed.onFocus(rowKey(rows[index]))}>{children(rows[index],index)}</div>
    </Fragment>)}
    {windowed.after > 0 && <div aria-hidden="true" style={{height:windowed.after}} />}
  </div>;
}
