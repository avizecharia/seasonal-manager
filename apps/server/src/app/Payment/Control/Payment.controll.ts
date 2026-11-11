import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CreatePaymentInput, createPaymentSchema, customerIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { PAYMENT_ROUTE } from '../Route/Payment.route';
import { PaymentService } from '../Service/Payment.servise';

const customerQuery = new JoiValidationPipe(customerIdQuerySchema, 'customerId חייב להיות מספר שלם חיובי');

@Controller(PAYMENT_ROUTE)
export class PaymentController {
  constructor(private readonly service: PaymentService) {}

  @Get()
  list(@Query(customerQuery) q: { customerId?: number }) {
    return this.service.list(q.customerId);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createPaymentSchema)) body: CreatePaymentInput) {
    return this.service.create(body);
  }
}
