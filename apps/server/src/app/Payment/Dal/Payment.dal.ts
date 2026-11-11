import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreatePaymentInput, PaymentDirection } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity } from '../../entities/entities';

@Injectable()
export class PaymentDal {
  constructor(
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
  ) {}

  customerExists(id: number) {
    return this.customers.existsBy({ id });
  }

  findCustomerPayments(customerId?: number) {
    return this.payments.find({
      where: { direction: PaymentDirection.FromCustomer, ...(customerId ? { customerId } : {}) },
      relations: { customer: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
  }

  async createFromCustomer(input: CreatePaymentInput) {
    const saved = await this.payments.save(
      this.payments.create({ ...input, direction: PaymentDirection.FromCustomer, dueDate: input.dueDate ?? null }),
    );
    return this.payments.findOneOrFail({ where: { id: saved.id }, relations: { customer: true } });
  }
}
