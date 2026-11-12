import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateProductInput, UpdateProductInput, createProductSchema, updateProductSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { idParam, productQuery, seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { PRODUCT_ROUTE } from '../Route/Product.route';
import { ProductService } from '../Service/Product.servise';

@Controller(PRODUCT_ROUTE)
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Get()
  list(@Query(productQuery) q: { seasonId: number; supplierId?: number }) {
    return this.service.forSeason(q.seasonId, q.supplierId);
  }

  @Get(':id/buyers')
  buyers(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.buyers(p.id, q.seasonId);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateProductSchema)) body: UpdateProductInput) {
    return this.service.update(p.id, body);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createProductSchema)) body: CreateProductInput) {
    return this.service.create(body);
  }
}
