import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateCustomerInput, CustomerSeasonReport, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { CustomerDal } from '../Dal/Customer.dal';
import { todayInIsrael } from '../../Payment/Helpers/Payment.helpers';
import { toSaleRow } from '../../Sale/Helpers/Sale.helpers';
import { toCustomerReport, toCustomerWithBalance } from '../Helpers/Customer.helpers';

@Injectable()
export class CustomerService {
  constructor(private readonly dal: CustomerDal) {}

  async listWithBalances(): Promise<CustomerWithBalance[]> {
    const today = todayInIsrael();
    const [customers, salesTotals, paymentsTotals, pendingChecks] = await Promise.all([
      this.dal.findAll(),
      this.dal.salesTotals(),
      this.dal.paymentsTotals(today, 'cleared'),
      this.dal.paymentsTotals(today, 'pending'),
    ]);
    return customers.map((customer) => toCustomerWithBalance(customer, salesTotals, paymentsTotals, pendingChecks));
  }

  async lastSeasonReport(customerId: number, currentSeasonId: number): Promise<CustomerSeasonReport> {
    const customer = (await this.listWithBalances()).find((c) => c.id === customerId);
    if (!customer) throw new NotFoundException('הלקוח לא נמצא');
    const previous = await this.dal.findPreviousSeason(currentSeasonId);
    const sales = previous ? (await this.dal.findSales(customerId, previous.id)).map(toSaleRow) : [];
    return toCustomerReport(customer, previous?.name, sales);
  }

  async create(input: CreateCustomerInput): Promise<CustomerWithBalance> {
    const customer = await this.dal.create(input);
    return toCustomerWithBalance(customer, [], []);
  }
}
