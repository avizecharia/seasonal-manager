import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateProductInput, UpdateNotesInput, UpdateProductInput, createProductSchema, updateNotesSchema, updateProductSchema } from '@seasonal-manager/shared-types';
import { normalizeNotes } from '../../Shared/Helpers/Notes.helpers';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { idParam, productQuery, seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { PRODUCT_ROUTE } from '../Route/Product.route';
import { ProductService } from '../Service/Product.servise';

@Controller(PRODUCT_ROUTE)
export class ProductController {
  constructor(private readonly service: ProductService) {}

  @Get()
  list(@Query(productQuery) q: { seasonId: number; supplierId?: number }, @Query('includeArchived') includeArchived?: string) {
    return this.service.forSeason(q.seasonId, q.supplierId, includeArchived === 'true');
  }

  @Get(':id/delete-preview')
  deletePreview(@Param(idParam) p: { id: number }) {
    return this.service.deletePreview(p.id);
  }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Patch(':id/restore')
  @HttpCode(204)
  restore(@Param(idParam) p: { id: number }) {
    return this.service.restore(p.id);
  }

  @Delete(':id')
  remove(@Param(idParam) p: { id: number }) {
    return this.service.remove(p.id);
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
