import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';
import { useRef, useState } from 'react';
import { ClosingResult } from '@seasonal-manager/shared-types';
import { ApiError } from '@seasonal-manager/client-utils';
import { useAsync } from '@seasonal-manager/client-utils';
import { toggleSelection } from '../../Helpers/Expense/Expense.helpers';
import { approveClosing, fetchClosingProposal } from '../../Services/Closing/Closing.servise';

export function useClosing(seasonId: number) {
  const [reloadKey, setReloadKey] = useState(0);
  useBusinessDataRefresh('action',()=>setReloadKey(k=>k+1),seasonId);
  const proposal = useAsync(() => fetchClosingProposal(seasonId), [seasonId, reloadKey]);
  const [selected, setSelected] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [result, setResult] = useState<ClosingResult | null>(null);

  async function approve() {
    if (inFlight.current) return;
    inFlight.current = true;
    setErrors([]);
    setSaving(true);
    try {
      setResult(await approveClosing({ seasonId, boxIds: selected }));
      setSelected([]);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setErrors(err instanceof ApiError && err.errors.length ? err.errors : [(err as Error).message || 'שגיאה בסגירה']);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const allIds = proposal.data?.items.map((i) => i.boxId) ?? [];
  return { proposal: proposal.data, error: proposal.error, selected, errors, saving, result, approve, toggle: (id: number) => setSelected((s) => toggleSelection(s, id)), selectAll: () => setSelected(allIds) };
}
