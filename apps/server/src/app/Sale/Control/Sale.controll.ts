import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CreateSaleInput, createSaleSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { SALE_ROUTE } from '../Route/Sale.route';
import { SaleService } from '../Service/Sale.servise';

@Controller(SALE_ROUTE)
export class SaleController {
  constructor(private readonly service: SaleService) {}

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createSaleSchema)) body: CreateSaleInput) {
    return this.service.create(body);
  }
}
