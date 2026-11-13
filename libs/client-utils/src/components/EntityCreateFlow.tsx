import { ReactNode, useState } from 'react';
import { Modal } from './Modal';

/**
 * Generic "create entity in a modal" flow: a page heading with an add button,
 * a success notice after saving, and the creation form inside a Modal.
 * The page owns data reloading through onCreated; the form calls the onCreated
 * it receives once the entity is saved.
 */
export function EntityCreateFlow({ heading, addLabel, modalTitle, savedNotice, onCreated, renderForm }: {
  heading: string;
  addLabel: string;
  modalTitle: string;
  savedNotice: string;
  onCreated?: () => void;
  renderForm: (onCreated: () => void) => ReactNode;
}) {
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const done = () => {
    setCreating(false);
    setSaved(true);
    onCreated?.();
  };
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
