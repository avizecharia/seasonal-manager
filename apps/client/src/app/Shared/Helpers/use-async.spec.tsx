import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpStatusError, useAsync } from '@seasonal-manager/client-utils';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('useAsync refresh resilience', () => {
  it('keeps the last data during a reload and marks refreshError when that reload fails', async () => {
    const loads: ReturnType<typeof deferred<string[]>>[] = [];
    const hook = renderHook(() => useAsync(() => { const d = deferred<string[]>(); loads.push(d); return d.promise; }, []));
    await act(async () => loads[0].resolve(['a']));
    expect(hook.result.current.data).toEqual(['a']);
    act(() => hook.result.current.reload());
    await waitFor(() => expect(loads.length).toBe(2));
    expect(hook.result.current.data).toEqual(['a']);
    await act(async () => loads[1].reject(new Error('boom')));
    expect(hook.result.current.refreshError).toBe(true);
    expect(hook.result.current.error).toBe(true);
    expect(hook.result.current.data).toEqual(['a']);
  });

  it('initial load failure shows error with no data and no refreshError', async () => {
    const d = deferred<string[]>();
    const hook = renderHook(() => useAsync(() => d.promise, []));
    await act(async () => d.reject(new Error('boom')));
    expect(hook.result.current.error).toBe(true);
    expect(hook.result.current.refreshError).toBe(false);
    expect(hook.result.current.data).toBeNull();
  });

  it('a deps change resets to loading', async () => {
    const loads: ReturnType<typeof deferred<string[]>>[] = [];
    const hook = renderHook(({ dep }) => useAsync(() => { const d = deferred<string[]>(); loads.push(d); return d.promise; }, [dep]), { initialProps: { dep: 1 } });
    await act(async () => loads[0].resolve(['a']));
    expect(hook.result.current.data).toEqual(['a']);
    act(() => hook.rerender({ dep: 2 }));
    expect(hook.result.current.data).toBeNull();
    await act(async () => loads[1].resolve(['b']));
    expect(hook.result.current.data).toEqual(['b']);
  });

  it('update applies a confirmed local change without waiting for the reload', async () => {
    const d = deferred<string[]>();
    const hook = renderHook(() => useAsync(() => d.promise, []));
    await act(async () => d.resolve(['a', 'b']));
    act(() => hook.result.current.update((list) => list?.filter((x) => x !== 'b') ?? list));
    expect(hook.result.current.data).toEqual(['a']);
  });

  it('a stale in-flight response cannot resurrect a locally removed row', async () => {
    const loads: ReturnType<typeof deferred<string[]>>[] = [];
    const hook = renderHook(() => useAsync(() => { const d = deferred<string[]>(); loads.push(d); return d.promise; }, []));
    await act(async () => loads[0].resolve(['a', 'b']));
    act(() => hook.result.current.reload());
    await waitFor(() => expect(loads.length).toBe(2));
    act(() => hook.result.current.update((list) => list?.filter((x) => x !== 'b') ?? list));
    expect(hook.result.current.data).toEqual(['a']);
    // The slow reload started before the local removal resolves with the old list: it must be ignored.
    await act(async () => loads[1].resolve(['a', 'b']));
    expect(hook.result.current.data).toEqual(['a']);
  });

  it('404 marks gone, not a retryable error', async () => {
    const d = deferred<string[]>();
    const hook = renderHook(() => useAsync(() => d.promise, []));
    await act(async () => d.reject(new HttpStatusError(404)));
    expect(hook.result.current.gone).toBe(true);
    expect(hook.result.current.error).toBe(false);
    expect(hook.result.current.refreshError).toBe(false);
  });
});
