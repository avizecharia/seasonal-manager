import { useEffect, useState } from 'react';
import { NOTICE_EVENT, NoticeDetail } from '../helpers/Notice';

/** Mounted once at the app root; shows the latest notice for a few seconds. */
export function NoticeHost() {
  const [notice, setNotice] = useState<NoticeDetail | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onNotice = (e: Event) => {
      setNotice((e as CustomEvent<NoticeDetail>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setNotice(null), 5000);
    };
    window.addEventListener(NOTICE_EVENT, onNotice);
    return () => { window.removeEventListener(NOTICE_EVENT, onNotice); clearTimeout(timer); };
  }, []);
  if (!notice) return null;
  return (
    <div className={`toast ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} onClick={() => setNotice(null)}>
      {notice.message}
    </div>
  );
}
