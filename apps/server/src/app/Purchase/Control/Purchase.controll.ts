import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreatePurchaseInput, createPurchaseSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { idParam, seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { PURCHASE_ROUTE } from '../Route/Purchase.route';
import { PurchaseService } from '../Service/Purchase.servise';

@Controller(PURCHASE_ROUTE)
export class PurchaseController {
  constructor(private readonly service: PurchaseService) {}

  @Get()
  list(@Query(seasonQuery) q: { seasonId: number }) {
    return this.service.list(q.seasonId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createPurchaseSchema)) body: CreatePurchaseInput) {
    return this.service.create(body);
  }

  @Patch(':id/activate')
  @HttpCode(204)
  activate(@Param(idParam) p: { id: number }) {
    return this.service.activate(p.id);
  }

  @Patch(':id/fulfill')
  @HttpCode(204)
  fulfill(@Param(idParam) p: { id: number }) {
    return this.service.fulfill(p.id);
  }
}
