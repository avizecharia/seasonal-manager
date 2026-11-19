import { ReactNode, useState } from 'react';
import { DeletePreview, DeleteResult } from '@seasonal-manager/shared-types';
import { isUncertainOutcome } from '../http/Http';
import { messageOf } from '../helpers/Errors';
import { showNotice } from '../helpers/Notice';
import { useConfirmedAction } from '../hooks/UseConfirmedAction';
import { Modal } from './Modal';
import { NotesSection } from './NotesSection';
import { useReadOnly } from './ReadOnly';

export interface DeleteFlow {
  /** Display name used in the confirmation, e.g. `הלקוח "דוד כהן"`. */
  entityName: string;
  /** Fetches the real outcome (delete or archive) before the user confirms. */
  preview: () => Promise<DeletePreview>;
  confirm: () => Promise<DeleteResult>;
  onDone: (result: DeleteResult) => void;
  /**
   * Optional status probe used after a connection drop, when preview is static text that cannot
   * fail with 404. Must reject with a 404 when the record is no longer available. Default: preview.
   */
  probe?: () => Promise<unknown>;
}

export interface NotesConfig {
  value: string | null | undefined;
  save: (notes: string | null) => Promise<void>;
  onSaved?: () => void;
}

/** Second, deliberate confirmation for deletion: states exactly what will happen before the user approves. */
const iconProps = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
export const PencilIcon = () => <svg {...iconProps}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>;
export const TrashIcon = () => <svg {...iconProps}><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /></svg>;

export function ConfirmDialog({ entityName, preview, busy, error, onCancel, onConfirm, title, confirmLabel }: {
  entityName: string;
  /** Overrides the default "מחיקה - name" title (for non-delete confirmations). */
  title?: string;
  confirmLabel?: string;
  preview: DeletePreview | null;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const archiving = preview?.action === 'archive';
  return (
    <Modal title={title ?? `מחיקה - ${entityName}`} onClose={onCancel}>
      {!preview && !error && <div className="status">טוען...</div>}
      {error && <div className="errors" role="alert">{error}</div>}
      {preview && (
        <>
          <ul className="errors" style={{ color: '#333', background: '#f7f7f7' }}>{preview.info.map((line) => <li key={line}>{line}</li>)}</ul>
          <div className="actions">
            <button type="button" className="secondary" onClick={onCancel}>ביטול</button>
            <button type="button" className="danger" disabled={busy} onClick={onConfirm}>
              {busy ? (archiving ? 'מעביר...' : confirmLabel ? 'מבצע...' : 'מוחק...') : confirmLabel ? confirmLabel : archiving ? 'אישור - העברה לארכיון' : 'אישור מחיקה'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

/**
 * Generic record popup shared by every entity: view mode with the record's details,
 * related actions and notes; an edit mode inside the same popup; and a separate
 * red delete button that opens a second confirmation popup naming the record.
 */
export function EntityDetailsFlow({ title, onClose, view, edit, deleteFlow, notes, actions }: {
  title: string;
  onClose: () => void;
  view: ReactNode;
  /** Render prop for edit mode; the callback returns to view mode. */
  edit?: (done: () => void) => ReactNode;
  deleteFlow?: DeleteFlow;
  notes?: NotesConfig;
  /** Extra view-mode buttons (related actions). */
  actions?: ReactNode;
}) {
  const readOnly = useReadOnly();
  const [mode, setMode] = useState<'view' | 'edit' | 'confirm'>('view');
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [askError, setAskError] = useState('');

  /**
   * Delete and confirmation are one lifecycle (useConfirmedAction): a lost connection never shows success
   * and never re-sends the delete silently - the next click first checks the record's current status, and
   * only a fresh confirmation with the CURRENT impact preview re-sends. A 404 anywhere means the record
   * is no longer available (it says nothing about WHO removed it), so it recovers with neutral wording.
   */
  const action = useConfirmedAction<DeletePreview, DeleteResult>({
    preview: () => (deleteFlow ? deleteFlow.preview() : Promise.reject(new Error('no delete flow'))),
    probe: deleteFlow?.probe,
    confirm: () => (deleteFlow ? deleteFlow.confirm() : Promise.reject(new Error('no delete flow'))),
    onDone: (result) => deleteFlow?.onDone(result ?? { archived: false }),
    onNotice: showNotice,
    successNotice: (result) => (result.archived ? 'הועבר לארכיון בהצלחה' : 'נמחק בהצלחה'),
  });

  const askDelete = async () => {
    action.reset();
    setAskError('');
    setPreview(null);
    setMode('confirm');
    try {
      setPreview(await deleteFlow!.preview());
    } catch (err) {
      setAskError(isUncertainOutcome(err) ? 'אין חיבור כרגע - פרטי המחיקה ייטענו כשהחיבור יחזור. נסו שוב.' : messageOf(err).join(' '));
    }
  };

  return (
    <>
      <Modal title={mode === 'edit' ? `עריכה - ${title}` : title} onClose={onClose}>
        {mode === 'edit' && edit ? (
          edit(() => { setMode('view'); showNotice('השינויים נשמרו בהצלחה'); })
        ) : (
          <>
            {view}
            {notes && <NotesSection value={notes.value} save={notes.save} onSaved={notes.onSaved} />}
            <div className="actions">
              {actions}
              {!readOnly && edit && <button type="button" className="secondary icon-action" aria-label="עריכה" title="עריכה" onClick={() => setMode('edit')}><PencilIcon /></button>}
              {!readOnly && deleteFlow && <button type="button" className="danger icon-action" aria-label="מחיקה" title="מחיקה" onClick={askDelete}><TrashIcon /></button>}
            </div>
          </>
        )}
      </Modal>
      {mode === 'confirm' && deleteFlow && (
        <ConfirmDialog
          entityName={deleteFlow.entityName}
          preview={action.freshPreview ?? preview}
          busy={action.busy}
          error={askError || action.error}
          onCancel={() => { action.reset(); setMode('view'); }}
          onConfirm={action.confirm}
        />
      )}
    </>
  );
}
