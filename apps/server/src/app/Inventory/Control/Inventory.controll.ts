import { Controller, Get, Query } from '@nestjs/common';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';

import { InventoryService } from '../Service/Inventory.servise';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly service: InventoryService) {}

  @Get('availability')
  availability(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.availability(q.seasonId);
  }

  @Get('low-stock')
  lowStock(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.lowStock(q.seasonId);
  }

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }
}
