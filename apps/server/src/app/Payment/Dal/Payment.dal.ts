import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreatePaymentInput, CreateSupplierPaymentInput, PaymentDirection } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity, SupplierEntity } from '../../entities/entities';

@Injectable()
export class PaymentDal {
  constructor(
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  customerExists(id: number) {
    return this.customers.existsBy({ id });
  }

  supplierExists(id: number) {
    return this.suppliers.existsBy({ id });
  }

  createToSupplier(input: CreateSupplierPaymentInput) {
    return this.payments.save(this.payments.create({ ...input, direction: PaymentDirection.ToSupplier }));
  }

  findCustomerPayments(customerId?: number) {
    return this.payments.find({
      where: { direction: PaymentDirection.FromCustomer, ...(customerId ? { customerId } : {}) },
      relations: { customer: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
  }

  findCustomerPayment(id: number) {
    return this.payments.findOneBy({ id, direction: PaymentDirection.FromCustomer });
  }

  markRedeemed(id: number, redeemedAt: string) {
    return this.payments.update({ id }, { redeemedAt });
  }

  async createFromCustomer(input: CreatePaymentInput) {
    const saved = await this.payments.save(
      this.payments.create({ ...input, direction: PaymentDirection.FromCustomer, dueDate: input.dueDate ?? null }),
    );
    return this.payments.findOneOrFail({ where: { id: saved.id }, relations: { customer: true } });
  }
}
