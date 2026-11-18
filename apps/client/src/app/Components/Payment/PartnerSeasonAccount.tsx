import { useEffect, useRef, useState } from 'react';
import { PartnerSeasonAccount as Account } from '@seasonal-manager/shared-types';
import { formatMoney, getJson, useReloadable } from '@seasonal-manager/client-utils';
const label = (n: number, supplier: boolean) => n > 0 ? (supplier ? 'חוב לספק' : 'חוב הלקוח') : n < 0 ? (supplier ? 'יתרת זכות אצל הספק' : 'יתרת זכות ללקוח') : 'מאוזן';
export function PartnerSeasonAccount({ partyId, supplier = false, onGone }: { partyId: number; supplier?: boolean; onGone?: () => void }) {
  const { data, error, gone, reload } = useReloadable(() => getJson<Account>(`/api/payments/${supplier ? 'supplier' : 'customer'}/${partyId}/account`), [partyId, supplier]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<number | null | undefined>(undefined);
  // Report a 404 once per failure so the parent can verify the record is really gone; the retry stays available meanwhile.
  const reported = useRef(false);
  useEffect(() => {
    if (!gone) { reported.current = false; return; }
    if (!reported.current) { reported.current = true; onGone?.(); }
  }, [gone, onGone]);
  if (error || gone) return <div className="status error" role="alert">שגיאה בטעינת היתרות <button type="button" className="secondary" onClick={reload}>נסה שוב</button></div>;
  if (!data) return <div role="status">טוען יתרות...</div>;
  return <section><button type="button" className="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>יתרת כל העונות: {label(data.balance, supplier)} {formatMoney(Math.abs(data.balance))}</button>
    {open && <><h4>יתרות לפי עונה</h4>{data.seasons.length === 0 && <p>אין תנועות בחשבון</p>}{data.seasons.map((s) => <div key={s.seasonId ?? 'unassigned'}>
      <button type="button" className="secondary" aria-expanded={selected === s.seasonId} onClick={() => setSelected(selected === s.seasonId ? undefined : s.seasonId)}>{s.seasonName}: {label(s.balance, supplier)} {formatMoney(Math.abs(s.balance))}</button>
      {selected === s.seasonId && <div><p>חיובים: {formatMoney(s.charges)} · שולם: {formatMoney(s.paid)}</p>{s.pendingChecks > 0 && <p>צ'קים שטרם נפרעו: {formatMoney(s.pendingChecks)}</p>}{s.payments.length === 0 ? <p>אין תשלומים לעונה זו</p> : <ul>{s.payments.map((p) => <li key={p.id}>{p.paidAt} · {formatMoney(p.amount)}{p.pending ? ' · טרם נפרע' : ''}</li>)}</ul>}</div>}
    </div>)}</>}
  </section>;
}
