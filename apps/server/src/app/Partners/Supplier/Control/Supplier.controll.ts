import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CreateSupplierInput, createSupplierSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../../Shared/Helpers/JoiValidation.pipe';
import { SUPPLIER_ROUTE } from '../Route/Supplier.route';
import { SupplierService } from '../Service/Supplier.servise';

@Controller(SUPPLIER_ROUTE)
export class SupplierController {
  constructor(private readonly service: SupplierService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSupplierSchema)) body: CreateSupplierInput) {
    return this.service.create(body);
  }

  @Get('settlements')
  settlements() {
    return this.service.settlements();
  }
}

