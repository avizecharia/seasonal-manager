import { fetchAvailability, fetchInventory } from '../../Services/Inventory/Inventory.servise';
import { useAsync } from '@seasonal-manager/client-utils';
import { useBusinessDataRefresh } from '../../Helpers/Shared/BusinessData.helpers';

/**
 * The inventory list counts every non-draft sale as taking its box and shows the latest
 * non-draft purchase cost per product (Inventory.dal latestPurchaseCosts), so ACTIVE
 * order AND active purchase commits change it; draft commits are skipped, status-less
 * events apply.
 */
export const useInventory = (seasonId: number) => {
  const state = useAsync(() => fetchInventory(seasonId), [seasonId]);
  useBusinessDataRefresh(['order', 'purchase'], state.reload, seasonId, ['active']);
  return state;
};

export const useAvailability = (seasonId: number) => {
  const state = useAsync(() => fetchAvailability(seasonId), [seasonId]);
  useBusinessDataRefresh('order', state.reload, seasonId, ['active']);
  return state;
};
