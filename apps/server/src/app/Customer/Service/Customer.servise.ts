import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateCustomerInput, UpdateCustomerInput, CustomerSeasonReport, CustomerWithBalance } from '@seasonal-manager/shared-types';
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

  async update(id: number, { type }: UpdateCustomerInput): Promise<CustomerWithBalance> {
    if (!(await this.dal.findById(id))) throw new NotFoundException('הלקוח לא נמצא');
    await this.dal.update(id, type);
    return (await this.listWithBalances()).find((c) => c.id === id) as CustomerWithBalance;
  }

  async seasonPurchases(customerId: number, seasonId: number): Promise<CustomerSeasonReport> {
    const customer = (await this.listWithBalances()).find((c) => c.id === customerId);
    if (!customer) throw new NotFoundException('הלקוח לא נמצא');
    const season = await this.dal.findSeason(seasonId);
    if (!season) throw new NotFoundException('העונה לא נמצאה');
    const sales = (await this.dal.findSales(customerId, seasonId)).map(toSaleRow);
    return toCustomerReport(customer, season.name, sales);
  }

  async lastSeasonReport(customerId: number, currentSeasonId: number): Promise<CustomerSeasonReport> {
    const customer = (await this.listWithBalances()).find((c) => c.id === customerId);
    if (!customer) throw new NotFoundException('הלקוח לא נמצא');
    const previous = await this.dal.findPreviousSeason(currentSeasonId);
    const sales = previous ? (await this.dal.findSales(customerId, previous.id)).map(toSaleRow) : [];
    return toCustomerReport(customer, previous?.name, sales);
  }

  async create(input: CreateCustomerInput): Promise<CustomerWithBalance> {
    if (await this.dal.findByName(input.name)) throw new BadRequestException('לקוח בשם זה כבר קיים');
    const customer = await this.dal.create(input);
    return toCustomerWithBalance(customer, [], []);
  }
}

