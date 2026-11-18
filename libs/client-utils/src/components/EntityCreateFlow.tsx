import { ReactNode, useEffect, useState } from 'react';
import { Modal } from './Modal';
import { useReadOnly } from './ReadOnly';

/**
 * Generic "create entity in a modal" flow: a page heading with an add button,
 * a success notice after saving, and the creation form inside a Modal.
 * The page owns data reloading through onCreated; the form calls the onCreated
 * it receives once the entity is saved, optionally passing the created entity.
 */
export function EntityCreateFlow<T = void>({ heading, addLabel, modalTitle, savedNotice, onCreated, renderForm }: {
  heading: string;
  addLabel: string;
  modalTitle: string;
  savedNotice: string;
  onCreated?: (created?: T) => void;
  renderForm: (onCreated: (created?: T) => void) => ReactNode;
}) {
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const readOnly = useReadOnly();
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(false), 5000);
    return () => clearTimeout(timer);
  }, [saved]);
  const done = (created?: T) => {
    setCreating(false);
    setSaved(true);
    onCreated?.(created);
  };
  if (readOnly) return <div className="page-heading"><h2>{heading}</h2></div>;
  return (
    <>
      <div className="page-heading">
        <h2>{heading}</h2>
        <button type="button" className="primary" onClick={() => { setSaved(false); setCreating(true); }}>{addLabel}</button>
      </div>
      {saved && <div className="notice" role="status">{savedNotice}</div>}
      {creating && <Modal title={modalTitle} onClose={() => setCreating(false)}>{renderForm(done)}</Modal>}
    </>
  );
}
