import { useState } from 'react';
import { useAsync } from './UseAsync';

export function useSelectedReport<T>(load: (id: number, seasonId: number) => Promise<T>, seasonId: number) {
  const [id, setId] = useState<number | null>(null);
  const { data, error, reload } = useAsync(() => id ? load(id, seasonId) : Promise.resolve(null), [id, seasonId]);
  return { report: data, error, retry: reload, loading: id !== null && !data && !error, open: setId, close: () => setId(null), isOpen: id !== null };
}
