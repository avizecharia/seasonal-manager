import { Injectable } from '@nestjs/common';
import { InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { InventoryDal } from '../Dal/Inventory.dal';
import { toAvailabilityRows, toInventoryRows } from '../Helpers/Inventory.helpers';
import { AssistantLowStockDal } from '../../Assistant/Dal/AssistantLowStock.dal';
import { LowStockRow } from '../../Assistant/Helpers/Assistant.lowstock';

@Injectable()
export class InventoryService {
  constructor(private readonly dal: InventoryDal, private readonly lowStockDal: AssistantLowStockDal) {}

  /** Regular-app low-stock list for one owned season: delegates to the canonical
   * physical-carton low-stock query (AssistantLowStockDal) - no second formula here. */
  async lowStock(seasonId: number): Promise<LowStockRow[]> {
    if (!(await this.lowStockDal.seasonExists(seasonId))) return [];
    return await this.lowStockDal.lowStock(seasonId);
  }

  async availability(seasonId: number): Promise<ProductAvailabilityRow[]> {
    const [boxes, soldBoxIds, reserved] = await Promise.all([
      this.dal.findBySeason(seasonId),
      this.dal.soldBoxIds(seasonId),
      this.dal.findReservedBySeason(seasonId),
    ]);
    return toAvailabilityRows(boxes, soldBoxIds, reserved);
  }

  async list(seasonId: number): Promise<InventoryRow[]> {
    const [boxes, soldBoxIds, costByProduct] = await Promise.all([
      this.dal.findBySeason(seasonId),
      this.dal.soldBoxIds(seasonId),
      this.dal.latestPurchaseCosts(seasonId),
    ]);
    return toInventoryRows(boxes, soldBoxIds, costByProduct);
  }
}
