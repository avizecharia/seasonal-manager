import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CreateCustomerInput, createCustomerSchema } from '@seasonal-manager/shared-types';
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

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createCustomerSchema)) body: CreateCustomerInput) {
    return this.service.create(body);
  }
}
