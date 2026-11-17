import { ensureOwned } from '../../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateCustomerInput, DeletePreview, DeleteResult, UpdateCustomerInput, CustomerAccount, CustomerSeasonReport, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { CustomerDal } from '../Dal/Customer.dal';
import { todayIsraelAnchor } from '../../../Payment/Helpers/Payment.helpers';
import { toSaleRow } from '../../../Transactions/Sale/Helpers/Sale.helpers';
import { toCustomerAccount, toCustomerReport, toCustomerWithBalance } from '../Helpers/Customer.helpers';

@Injectable()
export class CustomerService {
  constructor(private readonly dal: CustomerDal) {}

  async listWithBalances(includeArchived = false): Promise<CustomerWithBalance[]> {
    const today = todayIsraelAnchor();
    const [customers, salesTotals, paymentsTotals, pendingChecks] = await Promise.all([
      this.dal.findAll(includeArchived),
      this.dal.salesTotals(),
      this.dal.paymentsTotals(today, 'cleared'),
      this.dal.paymentsTotals(today, 'pending'),
    ]);
    return customers.map((customer) => toCustomerWithBalance(customer, salesTotals, paymentsTotals, pendingChecks));
  }

  async update(id: number, input: UpdateCustomerInput): Promise<CustomerWithBalance> {
    const customer = ensureOwned(await this.dal.findById(id), 'הלקוח לא נמצא');
    if (customer.archivedAt) throw new BadRequestException('הלקוח בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    if (input.name !== undefined) {
      const existing = await this.dal.findByName(input.name);
      if (existing && existing.id !== id) throw new BadRequestException('לקוח בשם זה כבר קיים');
    }
    const record: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'email', 'type'] as const) if (input[key] !== undefined) record[key] = input[key];
    await this.dal.update(id, record);
    return (await this.listWithBalances()).find((c) => c.id === id) as CustomerWithBalance;
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.findById(id), 'הלקוח לא נמצא');
    await this.dal.update(id, { notes });
  }

  async deletePreview(id: number): Promise<DeletePreview> {
    ensureOwned(await this.dal.findById(id), 'הלקוח לא נמצא');
    return this.dal.deletePreview(id);
  }

  async remove(id: number): Promise<DeleteResult> {
    const result = await this.dal.deleteOrArchive(id);
    return ensureOwned(result, 'הלקוח לא נמצא');
  }

  async restore(id: number): Promise<void> {
    ensureOwned(await this.dal.findById(id), 'הלקוח לא נמצא');
    await this.dal.restore(id);
  }

  async account(customerId: number, seasonId: number): Promise<CustomerAccount> {
    ensureOwned(await this.dal.findById(customerId), 'הלקוח לא נמצא');
    ensureOwned(await this.dal.findSeason(seasonId), 'העונה לא נמצאה');
    const today = todayIsraelAnchor();
    const [sales, paid, pending, season] = await Promise.all([
      this.dal.salesTotals(),
      this.dal.paymentsTotals(today, 'cleared'),
      this.dal.paymentsTotals(today, 'pending'),
      this.dal.seasonOrderTotals(customerId, seasonId),
    ]);
    return toCustomerAccount(customerId, sales, paid, pending, season);
  }

  async seasonPurchases(customerId: number, seasonId: number): Promise<CustomerSeasonReport> {
    const customer = ensureOwned((await this.listWithBalances()).find((c) => c.id === customerId), 'הלקוח לא נמצא');
    const season = ensureOwned(await this.dal.findSeason(seasonId), 'העונה לא נמצאה');
    const sales = (await this.dal.findSales(customerId, seasonId)).map(toSaleRow);
    return toCustomerReport(customer, season.name, sales);
  }

  async lastSeasonReport(customerId: number, currentSeasonId: number): Promise<CustomerSeasonReport> {
    const customer = ensureOwned((await this.listWithBalances()).find((c) => c.id === customerId), 'הלקוח לא נמצא');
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

