import { useAsync } from './UseAsync';

export function useReloadable<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const state = useAsync(load, deps);
  const runAndReload = async <Result>(action: () => Promise<Result>): Promise<Result> => {
    const result = await action();
    state.reload();
    return result;
  };
  return { ...state, runAndReload };
}
