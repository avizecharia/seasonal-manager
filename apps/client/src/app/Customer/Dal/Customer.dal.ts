import { CreateCustomerInput, CustomerWithBalance } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const getCustomers = () => getJson<CustomerWithBalance[]>('/api/customers');

export const postCustomer = (input: CreateCustomerInput) => postJson<CustomerWithBalance>('/api/customers', input);
