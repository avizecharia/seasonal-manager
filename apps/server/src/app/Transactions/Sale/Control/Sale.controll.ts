import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateSaleInput, createSaleSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { idParam, seasonQuery } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { SALE_ROUTE } from '../Route/Sale.route';
import { SaleService } from '../Service/Sale.servise';

@Controller(SALE_ROUTE)
export class SaleController {
  constructor(private readonly service: SaleService) {}

  @Get('groups')
  listGroups(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.listGroups(q.seasonId);
  }

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSaleSchema)) body: CreateSaleInput) {
    return this.service.create(body);
  }

  @Patch(':id/activate')
  @HttpCode(204)
  activateOrder(@Param(idParam) p: { id: number }) {
    return this.service.activateOrder(p.id);
  }

  @Patch(':id/pickup')
  @HttpCode(204)
  markPickedUp(@Param(idParam) p: { id: number }) {
    return this.service.markPickedUp(p.id);
  }

  @Delete(':id')
  @HttpCode(204)
  cancelOrder(@Param(idParam) p: { id: number }) {
    return this.service.cancelOrder(p.id);
  }
}

