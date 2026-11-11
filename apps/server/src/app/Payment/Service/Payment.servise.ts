import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePaymentInput, PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentDal } from '../Dal/Payment.dal';
import { toPaymentRow, todayInIsrael } from '../Helpers/Payment.helpers';

@Injectable()
export class PaymentService {
  constructor(private readonly dal: PaymentDal) {}

  async list(customerId?: number): Promise<PaymentRow[]> {
    const today = todayInIsrael();
    return (await this.dal.findCustomerPayments(customerId)).map((payment) => toPaymentRow(payment, today));
  }

  async create(input: CreatePaymentInput): Promise<PaymentRow> {
    if (!(await this.dal.customerExists(input.customerId))) throw new NotFoundException('הלקוח לא נמצא');
    return toPaymentRow(await this.dal.createFromCustomer(input), todayInIsrael());
  }
}
