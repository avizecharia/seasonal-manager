import { Injectable } from '@nestjs/common';
import { InventoryRow } from '@seasonal-manager/shared-types';
import { InventoryDal } from '../Dal/Inventory.dal';
import { toInventoryRow } from '../Helpers/Inventory.helpers';

@Injectable()
export class InventoryService {
  constructor(private readonly dal: InventoryDal) {}

  async list(seasonId: number): Promise<InventoryRow[]> {
    return (await this.dal.findBySeason(seasonId)).map(toInventoryRow);
  }
}
