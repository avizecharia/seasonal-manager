import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CreateProductInput, createProductSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { productQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { PRODUCT_ROUTE } from '../Route/Product.route';
import { ProductService } from '../Service/Product.servise';

@Controller(PRODUCT_ROUTE)
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Get()
  list(@Query(productQuery) q: { seasonId: number; supplierId?: number }) {
    return this.service.forSeason(q.seasonId, q.supplierId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createProductSchema)) body: CreateProductInput) {
    return this.service.create(body);
  }
}
