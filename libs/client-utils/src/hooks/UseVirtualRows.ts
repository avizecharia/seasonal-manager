import { FocusEvent, RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** Window-scroll virtualization. Measurements follow stable keys, never array positions. */
export function useVirtualRows<T>(rows: T[], rowKey: (row: T) => string | number, root: RefObject<HTMLElement | null>, estimate = 64) {
  const sizes = useRef(new Map<string | number, number>());
  const nodes = useRef(new Map<number, HTMLElement>());
  const [, refresh] = useState(0);
  const [printing, setPrinting] = useState(false);
  const [focused, setFocused] = useState<string | number | null>(null);
  const keys = rows.map(rowKey);
  // Offset construction is linear in data, DOM work is limited to the visible window.
  const offsets = [0];
  for (const key of keys) offsets.push(offsets[offsets.length - 1] + (sizes.current.get(key) ?? estimate));
  const top = root.current ? root.current.getBoundingClientRect().top + window.scrollY : 0;
  const localStart = Math.max(0, window.scrollY - top);
  const localEnd = Math.max(0, window.scrollY + window.innerHeight - top);
  const lower = (target: number) => {
    let lo = 0, hi = rows.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (offsets[mid + 1] < target) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const virtual = rows.length > 20 && !printing;
  const start = virtual ? Math.max(0, lower(localStart) - 2) : 0;
  const end = virtual ? Math.min(rows.length, lower(localEnd) + 3) : rows.length;
  const indices = Array.from({ length: end - start }, (_, i) => start + i);
  const focusIndex = focused === null ? -1 : keys.indexOf(focused);
  if (virtual && focusIndex >= 0 && !indices.includes(focusIndex)) indices.push(focusIndex);
  indices.sort((a, b) => a - b);
  const entries = indices.map((index, i) => ({ index, before: offsets[index] - offsets[i ? indices[i - 1] + 1 : 0] }));
  const after = offsets[rows.length] - offsets[indices.length ? indices[indices.length - 1] + 1 : 0];

  useEffect(() => {
    let frame = 0;
    const update = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; refresh((v) => v + 1); }); };
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', update); window.removeEventListener('resize', update); window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  useLayoutEffect(() => {
    const measure = () => {
      let changed = false;
      let anchorDelta = 0;
      for (const [index, node] of nodes.current) {
        const key = keys[index];
        if (key === undefined || !node.isConnected) continue;
        const height = node.getBoundingClientRect().height + (parseFloat(getComputedStyle(node).marginBottom) || 0);
        if (height > 0 && Math.abs((sizes.current.get(key) ?? estimate) - height) > .5) {
          const old = sizes.current.get(key) ?? estimate;
          if (offsets[index + 1] <= localStart) anchorDelta += height - old;
          sizes.current.set(key, height); changed = true;
        }
      }
      if (anchorDelta) window.scrollBy(0, anchorDelta);
      if (changed) refresh((v) => v + 1);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    for (const node of nodes.current.values()) observer?.observe(node);
    return () => observer?.disconnect();
  });
  // Drop old data measurements after filters/data changes, keeping keys still present.
  const keySet = useMemo(() => new Set(keys), [rows]);
  useEffect(() => { for (const key of sizes.current.keys()) if (!keySet.has(key)) sizes.current.delete(key); }, [keySet]);
  return { entries, after, printing,
    measureRef: (index: number) => (node: HTMLElement | null) => { if (node) nodes.current.set(index, node); else nodes.current.delete(index); },
    onFocus: (key: string | number) => setFocused(key),
    onBlur: (event: FocusEvent<HTMLElement>) => { if (!root.current?.contains(event.relatedTarget as Node)) setFocused(null); },
  };
}

export function useMobileLayout() {
  const [mobile, setMobile] = useState(() => window.innerWidth <= 640);
  useEffect(() => { const update = () => setMobile(window.innerWidth <= 640); window.addEventListener('resize', update); return () => window.removeEventListener('resize', update); }, []);
  return mobile;
}
