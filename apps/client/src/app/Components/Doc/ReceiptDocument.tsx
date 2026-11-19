import { ReactNode } from 'react';

export function ReceiptDocument({ title, subtitle, meta, children, total }: {
  title: string;
  subtitle: string;
  meta: [string, ReactNode][];
  children: ReactNode;
  total?: [string, ReactNode];
}) {
  return (
    <div className="receipt-doc">
      <div className="receipt-doc-header">
        <strong>ניהול עסק</strong>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      <dl className="receipt-doc-meta">
        {meta.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
      {children}
      {total && <p className="receipt-doc-total">{total[0]}: <strong>{total[1]}</strong></p>}
      <button type="button" className="primary no-print" onClick={() => window.print()}>הדפס / שמור כ-PDF</button>
    </div>
  );
}
