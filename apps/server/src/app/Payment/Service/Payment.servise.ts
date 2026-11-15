import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { CreatePaymentInput, PaymentMethod, CreateSupplierPaymentInput, DueCheck, PaymentRow } from '@seasonal-manager/shared-types';
import { PaymentDal } from '../Dal/Payment.dal';
import { toDueChecks, toPaymentRow, todayInIsrael } from '../Helpers/Payment.helpers';

@Injectable()
export class PaymentService {
  constructor(private readonly dal: PaymentDal) {}

  async list(customerId?: number): Promise<PaymentRow[]> {
    const today = todayInIsrael();
    const payments = customerId ? await this.dal.findCustomerPayments(customerId) : await this.dal.findAllPayments();
    return payments.map((payment) => toPaymentRow(payment, today));
  }

  async dueChecks(): Promise<DueCheck[]> {
    return toDueChecks(await this.dal.findCustomerPayments(), todayInIsrael());
  }

  async createSupplierPayment(input: CreateSupplierPaymentInput): Promise<{ id: number }> {
    ensureOwned(await this.dal.supplierExists(input.supplierId), 'הספק לא נמצא');
    const { id } = await this.dal.createToSupplier(input);
    return { id };
  }

  async redeem(id: number): Promise<void> {
    const payment = ensureOwned(await this.dal.findCustomerPayment(id), 'התשלום לא נמצא');
    if (payment.method !== PaymentMethod.Check || !payment.dueDate) throw new BadRequestException('רק צ׳ק דחוי אפשר לסמן כנפרע');
    if (payment.redeemedAt) throw new ConflictException('הצ׳ק כבר סומן כנפרע');
    await this.dal.markRedeemed(id, todayInIsrael());
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.findAny(id), 'התשלום לא נמצא');
    await this.dal.setNotes(id, notes);
  }

  async create(input: CreatePaymentInput): Promise<PaymentRow> {
    ensureOwned(await this.dal.customerExists(input.customerId), 'הלקוח לא נמצא');
    return toPaymentRow(await this.dal.createFromCustomer(input), todayInIsrael());
  }
}
