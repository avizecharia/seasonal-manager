import { Injectable } from '@nestjs/common';
import { InventoryRow, ProductAvailabilityRow } from '@seasonal-manager/shared-types';
import { InventoryDal } from '../Dal/Inventory.dal';
import { toAvailabilityRows, toInventoryRows } from '../Helpers/Inventory.helpers';

@Injectable()
export class InventoryService {
  constructor(private readonly dal: InventoryDal) {}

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
