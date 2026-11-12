import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreatePaymentInput, CreateSupplierPaymentInput, PaymentDirection } from '@seasonal-manager/shared-types';
import { CustomerEntity, PaymentEntity, SupplierEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class PaymentDal {
  constructor(
    @InjectRepository(PaymentEntity) private readonly payments: Repository<PaymentEntity>,
    @InjectRepository(CustomerEntity) private readonly customers: Repository<CustomerEntity>,
    @InjectRepository(SupplierEntity) private readonly suppliers: Repository<SupplierEntity>,
  ) {}

  customerExists(id: number) {
    return this.customers.existsBy({ id, userId: currentUserId() });
  }

  supplierExists(id: number) {
    return this.suppliers.existsBy({ id, userId: currentUserId() });
  }

  createToSupplier(input: CreateSupplierPaymentInput) {
    return this.payments.save(this.payments.create({ ...input, userId: currentUserId(), direction: PaymentDirection.ToSupplier }));
  }

  findCustomerPayments(customerId?: number) {
    return this.payments.find({
      where: { direction: PaymentDirection.FromCustomer, userId: currentUserId(), ...(customerId ? { customerId } : {}) },
      relations: { customer: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
  }

  findCustomerPayment(id: number) {
    return this.payments.findOneBy({ id, userId: currentUserId(), direction: PaymentDirection.FromCustomer });
  }

  markRedeemed(id: number, redeemedAt: string) {
    return this.payments.update({ id, userId: currentUserId() }, { redeemedAt });
  }

  async createFromCustomer(input: CreatePaymentInput) {
    const saved = await this.payments.save(
      this.payments.create({ ...input, userId: currentUserId(), direction: PaymentDirection.FromCustomer, dueDate: input.dueDate ?? null }),
    );
    return this.payments.findOneOrFail({ where: { id: saved.id }, relations: { customer: true } });
  }
}
