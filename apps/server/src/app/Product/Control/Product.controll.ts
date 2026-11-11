import { Controller, Get, Query } from '@nestjs/common';
import { seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { PRODUCT_ROUTE } from '../Route/Product.route';
import { ProductService } from '../Service/Product.servise';

@Controller(PRODUCT_ROUTE)
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.forSeason(q.seasonId);
  }
}
