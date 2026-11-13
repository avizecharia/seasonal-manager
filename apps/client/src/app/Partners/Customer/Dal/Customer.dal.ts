import { CreateCustomerInput, CustomerSeasonReport, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '@seasonal-manager/client-utils';

export const getCustomers = () => getJson<CustomerWithBalance[]>('/api/customers');

export const postCustomer = (input: CreateCustomerInput) => postJson<CustomerWithBalance>('/api/customers', input);

export const getSeasonPurchases = (customerId: number, seasonId: number) =>
  getJson<CustomerSeasonReport>(`/api/customers/${customerId}/purchases?seasonId=${seasonId}`);

export const getLastSeasonReport = (customerId: number, seasonId: number) =>
  getJson<CustomerSeasonReport>(`/api/customers/${customerId}/last-season-report?seasonId=${seasonId}`);

