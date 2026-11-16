import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CreatePaymentInput, CreateSupplierPaymentInput, UpdateNotesInput, createPaymentSchema, createSupplierPaymentSchema, customerIdQuerySchema, updateNotesSchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { normalizeNotes } from '../../Shared/Helpers/Notes.helpers';
import { idParam } from '../../Shared/Helpers/SeasonQuery.helpers';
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

  @Get('customer/:id/account')
  customerAccount(@Param(idParam) p: { id: number }) { return this.service.account(p.id, false); }

  @Get('supplier/:id/account')
  supplierAccount(@Param(idParam) p: { id: number }) { return this.service.account(p.id, true); }

  @Get('due-checks')
  dueChecks() {
    return this.service.dueChecks();
  }

  @Patch(':id/notes')
  @HttpCode(204)
  setNotes(@Param(idParam) p: { id: number }, @Body(new JoiValidationPipe(updateNotesSchema)) body: UpdateNotesInput) {
    return this.service.setNotes(p.id, normalizeNotes(body.notes));
  }

  @Patch(':id/redeem')
  @HttpCode(204)
  redeem(@Param(idParam) p: { id: number }) {
    return this.service.redeem(p.id);
  }

  @Post('supplier')
  @HttpCode(201)
  createSupplierPayment(@Body(new JoiValidationPipe(createSupplierPaymentSchema)) body: CreateSupplierPaymentInput) {
    return this.service.createSupplierPayment(body);
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createPaymentSchema)) body: CreatePaymentInput) {
    return this.service.create(body);
  }
}
