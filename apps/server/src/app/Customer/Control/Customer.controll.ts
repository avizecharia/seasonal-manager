import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CreateCustomerInput, createCustomerSchema } from '@seasonal-manager/shared-types';
import { idParam, seasonQuery } from '../../Shared/Helpers/SeasonQuery.helpers';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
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

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createCustomerSchema)) body: CreateCustomerInput) {
    return this.service.create(body);
  }
}
