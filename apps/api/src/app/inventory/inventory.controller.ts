import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { InventoryService } from './inventory.service';

/** מזהה עונה: מספר שלם חיובי בלבד. כל קלט אחר נדחה עם 400. */
export function parseSeasonId(raw?: string): number {
  if (raw === undefined) return 1;
  if (!/^[1-9][0-9]{0,8}$/.test(raw)) {
    throw new BadRequestException('seasonId חייב להיות מספר שלם חיובי');
  }
  return Number(raw);
}

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('seasons')
  seasons() {
    return this.inventory.seasons();
  }

  @Get('suppliers')
  suppliers() {
    return this.inventory.suppliers();
  }

  @Get('products')
  products(@Query('seasonId') seasonId?: string) {
    return this.inventory.productsForSeason(parseSeasonId(seasonId));
  }

  @Get('inventory')
  list(@Query('seasonId') seasonId?: string) {
    return this.inventory.list(parseSeasonId(seasonId));
  }
}
