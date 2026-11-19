import { ReactNode } from 'react';
import { useReadOnly } from './ReadOnly';
import { useAction } from '../hooks/UseAction';

/** Button for any record action: disabled and relabelled while running, notice on success or failure. */
export function ActionButton({ action, pendingLabel = 'מבצע...', successMessage, className, children, stopPropagation }: {
  action: () => unknown;
  pendingLabel?: string;
  successMessage?: string;
  className?: string;
  children: ReactNode;
  stopPropagation?: boolean;
}) {
  const { run, pending } = useAction();
  const readOnly = useReadOnly();
  if (readOnly) return null;
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={(e) => { if (stopPropagation) e.stopPropagation(); void run(async () => { await action(); }, successMessage); }}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
