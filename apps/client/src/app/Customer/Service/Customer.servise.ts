import { CreateCustomerInput } from '@seasonal-manager/shared-types';
import { getCustomers, postCustomer } from '../Dal/Customer.dal';

export const fetchCustomers = () => getCustomers();

export const createCustomer = (input: CreateCustomerInput) => postCustomer(input);
