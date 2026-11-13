import { CreateCustomerInput } from '@seasonal-manager/shared-types';
import { getCustomers, getSeasonPurchases, getLastSeasonReport, postCustomer } from '../Dal/Customer.dal';

export const fetchCustomers = () => getCustomers();

export const createCustomer = (input: CreateCustomerInput) => postCustomer(input);

export const fetchLastSeasonReport = (customerId: number, seasonId: number) => getLastSeasonReport(customerId, seasonId);

export const fetchSeasonPurchases = (customerId: number, seasonId: number) => getSeasonPurchases(customerId, seasonId);
