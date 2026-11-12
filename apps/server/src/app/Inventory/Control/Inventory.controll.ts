import { Controller, Get, Query } from '@nestjs/common';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { INVENTORY_ROUTE } from '../Route/Inventory.route';
import { InventoryService } from '../Service/Inventory.servise';

@Controller(INVENTORY_ROUTE)
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get('availability')
  availability(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.availability(q.seasonId);
  }

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }
}

