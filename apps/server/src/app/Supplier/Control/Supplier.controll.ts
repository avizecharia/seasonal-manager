import { Controller, Get } from '@nestjs/common';
import { SUPPLIER_ROUTE } from '../Route/Supplier.route';
import { SupplierService } from '../Service/Supplier.servise';

@Controller(SUPPLIER_ROUTE)
export class SupplierController {
  constructor(private readonly service: SupplierService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Get('settlements')
  settlements() {
    return this.service.settlements();
  }
}
