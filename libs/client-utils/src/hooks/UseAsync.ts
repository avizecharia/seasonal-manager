import { useEffect, useRef, useState } from 'react';
import { isNotFoundError } from '../http/Http';

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  /** A reload failed while previous data exists - the last good data stays on screen, with a retry hint. */
  const [refreshError, setRefreshError] = useState(false);
  /**
   * Signal that the last load failed with 404: the record MAY be gone. Not proof - a related record can
   * 404 too (e.g. a missing season), so panels probe the record's own endpoint before treating it as gone.
   */
  const [gone, setGone] = useState(false);
  const [tick, setTick] = useState(0);
  const hasData = useRef(false);
  const prevDeps = useRef(deps);
  /** Monotonic request id: a slow response may only land when no newer request (or a local update) superseded it. */
  const requestSeq = useRef(0);
  useEffect(() => {
    let live = true;
    const mySeq = ++requestSeq.current;
    // A reload keeps showing the last good data while it runs; only a real input change resets to loading.
    const depsChanged = prevDeps.current.length !== deps.length || prevDeps.current.some((d, i) => !Object.is(d, deps[i]));
    prevDeps.current = deps;
    if (depsChanged) {
      hasData.current = false;
      setData(null);
    }
    setError(false);
    setRefreshError(false);
    setGone(false);
    load()
      .then((d) => {
        if (!live || mySeq !== requestSeq.current) return;
        hasData.current = true;
        setData(d);
      })
      .catch((err) => {
        if (!live || mySeq !== requestSeq.current) return;
        if (isNotFoundError(err)) setGone(true);
        else {
          setError(true);
          if (hasData.current) setRefreshError(true);
        }
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  /**
   * A confirmed local change (e.g. a row deleted on the server) applied immediately, without waiting for
   * the reload. Invalidates any in-flight load: a stale response must never resurrect the removed row.
   */
  const update = (fn: (current: T | null) => T | null) => {
    requestSeq.current++;
    setData((current) => fn(current));
  };
  return { data, error, refreshError, gone, reload: () => setTick((t) => t + 1), update };
}
