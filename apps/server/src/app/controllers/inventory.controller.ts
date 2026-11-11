import { Controller, Get, Query } from '@nestjs/common';
import { seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../helpers/joi-validation.pipe';
import { ROUTES } from '../routes/routes';
import { InventoryService } from '../services/inventory.service';

const seasonQuery = new JoiValidationPipe(seasonIdQuerySchema, 'seasonId חייב להיות מספר שלם חיובי');

/** Controller: מקבל בקשה, מאמת עם Joi, קורא ל-Service ומחזיר תשובה. בלי לוגיקה עסקית. */
@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get(ROUTES.seasons)
  seasons() {
    return this.inventory.seasons();
  }

  @Get(ROUTES.suppliers)
  suppliers() {
    return this.inventory.suppliers();
  }

  @Get(ROUTES.products)
  products(@Query(seasonQuery) q: { seasonId: number }) {
    return this.inventory.productsForSeason(q.seasonId);
  }

  @Get(ROUTES.inventory)
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.inventory.list(q.seasonId);
  }
}
