import { useAsync } from '@seasonal-manager/client-utils';
import { useEffect, useRef } from 'react';

export const BUSINESS_DATA_CHANGED = 'business-data-changed';

/** The action domain conservatively invalidates all subscribed business queries after a general-action receipt.
 * Null season/status means the receipt does not pin that dimension.
 */
/** Business areas whose mounted queries refresh when a chat save commits. */
export type BusinessDataDomain = 'customer' | 'purchase' | 'order' | 'action';

export interface BusinessDataChange {
  domain: BusinessDataDomain;
  /**
   * The season the save committed into, pinned by the server into the durable receipt at
   * commit time (never the selection shown at notify time); null for season-less saves
   * such as customers, and for receipts stored before the field existed.
   */
  seasonId: number | null;
  /**
   * The committed save status from the durable receipt: 'draft' | 'active' from typed
   * producers (order ProposalSaveAction, purchase PurchaseStatus), null when unknown.
   * Inventory costs/availability and summary totals exclude drafts server-side, so
   * listeners for those queries pass statuses ['active'] and skip draft commits;
   * an event without a status always applies, conservatively. Producers never emit
   * any other string; the field is typed to make that a compile-time contract.
   */
  status?: 'draft' | 'active' | null;
}

/**
 * A committed chat save calls this (through the save panels' once-only notifier) so mounted
 * queries of the same area refetch without a manual reload. One save emits exactly one event
 * for its own domain; queries that show data a foreign domain changes (a customer account
 * balance after an order save) subscribe to that domain themselves.
 */
export const dispatchBusinessDataChanged = (change: BusinessDataChange) =>
  window.dispatchEvent(new CustomEvent(BUSINESS_DATA_CHANGED, { detail: change }));

/**
 * Calls onChange when a committed save in one of the given domains fires BUSINESS_DATA_CHANGED
 * for this query's context. An event pinned to a different season is ignored, so a save that
 * committed in one season never repaints another season's screen; an unpinned event always
 * applies. The listener is removed on unmount, the callback is read through a ref so
 * re-renders never resubscribe, and refetches do not emit the event - a refresh cannot
 * re-arm itself.
 */
export const useBusinessDataRefresh = (
  domains: BusinessDataDomain | BusinessDataDomain[],
  onChange: () => void,
  seasonId?: number,
  statuses?: readonly string[],
) => {
  const callback = useRef(onChange);
  callback.current = onChange;
  const key = Array.isArray(domains) ? domains.join(',') : domains;
  const statusKey = statuses ? statuses.join(',') : '';
  useEffect(() => {
    const wanted = key.split(',');
    const statuses = statusKey ? statusKey.split(',') : null;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<BusinessDataChange>).detail;
      if (!detail || (detail.domain !== 'action' && !wanted.includes(detail.domain))) return;
      if (seasonId !== undefined && detail.seasonId !== null && detail.seasonId !== seasonId) return;
      if (statuses && typeof detail.status === 'string' && !statuses.includes(detail.status)) return;
      callback.current();
    };
    window.addEventListener(BUSINESS_DATA_CHANGED, handler);
    return () => window.removeEventListener(BUSINESS_DATA_CHANGED, handler);
  }, [key, seasonId, statusKey]);
};

/** General-action catalog and business changes can invalidate mounted picker options too. */
export function useActionAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const state = useAsync(load, deps);
  useBusinessDataRefresh('action', state.reload);
  return state;
}
