import { Injectable } from '@nestjs/common';
import { InventoryRow } from '@seasonal-manager/shared-types';
import { InventoryDal } from '../Dal/Inventory.dal';
import { toInventoryRows } from '../Helpers/Inventory.helpers';

@Injectable()
export class InventoryService {
  constructor(private readonly dal: InventoryDal) {}

  async list(seasonId: number): Promise<InventoryRow[]> {
    const [boxes, soldByBox] = await Promise.all([this.dal.findBySeason(seasonId), this.dal.soldBySeason(seasonId)]);
    return toInventoryRows(boxes, soldByBox);
  }
}
