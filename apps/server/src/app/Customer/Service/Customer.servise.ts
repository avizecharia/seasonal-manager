import { Injectable } from '@nestjs/common';
import { CreateCustomerInput, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { CustomerDal } from '../Dal/Customer.dal';
import { todayInIsrael } from '../../Payment/Helpers/Payment.helpers';
import { toCustomerWithBalance } from '../Helpers/Customer.helpers';

@Injectable()
export class CustomerService {
  constructor(private readonly dal: CustomerDal) {}

  async listWithBalances(): Promise<CustomerWithBalance[]> {
    const [customers, salesTotals, paymentsTotals, pendingChecks] = await Promise.all([
      this.dal.findAll(),
      this.dal.salesTotals(),
      this.dal.paymentsTotals(),
      this.dal.paymentsTotals(todayInIsrael()),
    ]);
    return customers.map((customer) => toCustomerWithBalance(customer, salesTotals, paymentsTotals, pendingChecks));
  }

  async create(input: CreateCustomerInput): Promise<CustomerWithBalance> {
    const customer = await this.dal.create(input);
    return toCustomerWithBalance(customer, [], []);
  }
}
