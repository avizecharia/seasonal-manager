import { useRef, useState } from 'react';
import { messageOf } from '../helpers/Errors';
import { showNotice } from '../helpers/Notice';

/**
 * Runs one user action with a shared lifecycle: pending state, protection against repeat clicks,
 * a success notice only after the server confirmed, and a visible error otherwise.
 */
export function useAction() {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  async function run<T>(action: () => Promise<T> | T, successMessage?: string): Promise<T | undefined> {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setPending(true);
    try {
      const result = await action();
      if (successMessage) showNotice(successMessage);
      return result;
    } catch (error) {
      showNotice(messageOf(error).join(' '), 'error');
      return undefined;
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return { run, pending };
}
