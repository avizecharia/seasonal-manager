import { ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

const closeIconProps = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
export const CloseIcon = () => <svg {...closeIconProps}><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>;

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const dialog = (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={title} onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="modal-close" onClick={onClose} aria-label="סגור" title="סגור"><CloseIcon /></button>
        </div>
        {children}
      </div>
    </div>
  );
  return createPortal(dialog, document.body);
}

/**
 * Popup that opens immediately on click: shows a loading state inside, then the content when it arrives,
 * or an error with a retry button instead of staying stuck on loading.
 */
export function LoadingModal({ title, onClose, loading, error, onRetry, children }: {
  title: string;
  onClose: () => void;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      {error ? (
        <div className="errors" role="alert">
          שגיאה בטעינה. <button type="button" className="link" onClick={onRetry}>נסה שוב</button>
        </div>
      ) : loading ? (
        <div className="status" role="status">טוען...</div>
      ) : children}
    </Modal>
  );
}

