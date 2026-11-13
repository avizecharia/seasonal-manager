import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreateCustomerInput, UpdateCustomerInput, createCustomerSchema, updateCustomerSchema } from '@seasonal-manager/shared-types';
import { idParam, seasonQuery } from '../../../Shared/Helpers/SeasonQuery.helpers';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { CUSTOMER_ROUTE } from '../Route/Customer.route';
import { CustomerService } from '../Service/Customer.servise';

@Controller(CUSTOMER_ROUTE)
export class CustomerController {
  constructor(private readonly service: CustomerService) {}

  @Get()
  list() {
    return this.service.listWithBalances();
  }

  @Get(':id/last-season-report')
  lastSeasonReport(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.lastSeasonReport(p.id, q.seasonId);
  }

  @Get(':id/purchases')
  purchases(@Param(idParam) p: { id: number }, @Query(seasonQuery) q: { seasonId: number }) {
    return this.service.seasonPurchases(p.id, q.seasonId);
  }

  @Patch(':id')
  update(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateCustomerSchema)) body: UpdateCustomerInput) {
    return this.service.update(p.id, body);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createCustomerSchema)) body: CreateCustomerInput) {
    return this.service.create(body);
  }
}

