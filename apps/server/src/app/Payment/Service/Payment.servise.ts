import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePaymentInput, CreateSupplierPaymentInput, DueCheck, PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentDal } from '../Dal/Payment.dal';
import { toDueChecks, toPaymentRow, todayInIsrael } from '../Helpers/Payment.helpers';

@Injectable()
export class PaymentService {
  constructor(private readonly dal: PaymentDal) {}

  async list(customerId?: number): Promise<PaymentRow[]> {
    const today = todayInIsrael();
    return (await this.dal.findCustomerPayments(customerId)).map((payment) => toPaymentRow(payment, today));
  }

  async dueChecks(): Promise<DueCheck[]> {
    return toDueChecks(await this.dal.findCustomerPayments(), todayInIsrael());
  }

  async createSupplierPayment(input: CreateSupplierPaymentInput): Promise<{ id: number }> {
    if (!(await this.dal.supplierExists(input.supplierId))) throw new NotFoundException('הספק לא נמצא');
    const { id } = await this.dal.createToSupplier(input);
    return { id };
  }

  async create(input: CreatePaymentInput): Promise<PaymentRow> {
    if (!(await this.dal.customerExists(input.customerId))) throw new NotFoundException('הלקוח לא נמצא');
    return toPaymentRow(await this.dal.createFromCustomer(input), todayInIsrael());
  }
}
