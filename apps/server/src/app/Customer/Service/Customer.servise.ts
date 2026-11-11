import { Injectable } from '@nestjs/common';
import { CreateCustomerInput, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { CustomerDal } from '../Dal/Customer.dal';
import { toCustomerWithBalance } from '../Helpers/Customer.helpers';

@Injectable()
export class CustomerService {
  constructor(private readonly dal: CustomerDal) {}

  async listWithBalances(): Promise<CustomerWithBalance[]> {
    const [customers, salesTotals, paymentsTotals] = await Promise.all([
      this.dal.findAll(),
      this.dal.salesTotals(),
      this.dal.paymentsTotals(),
    ]);
    return customers.map((customer) => toCustomerWithBalance(customer, salesTotals, paymentsTotals));
  }

  async create(input: CreateCustomerInput): Promise<CustomerWithBalance> {
    const customer = await this.dal.create(input);
    return toCustomerWithBalance(customer, [], []);
  }
}
