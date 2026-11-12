import { CUSTOMER_TYPE_LABELS, CreateCustomerInput, CustomerType } from '@seasonal-manager/shared-types';

export interface CustomerFormState {
  name: string;
  phone: string;
  type: CustomerType | '';
}

export const emptyCustomerForm: CustomerFormState = { name: '', phone: '', type: '' };

export const CUSTOMER_TYPES = Object.values(CustomerType).map((value) => ({ value, label: CUSTOMER_TYPE_LABELS[value] }));

export function customerFormToInput({ name, phone, type }: CustomerFormState): CreateCustomerInput {
  const trimmedPhone = phone.trim();
  return {
    name: name.trim(),
    ...(trimmedPhone ? { phone: trimmedPhone } : {}),
    ...(type ? { type } : {}),
  };
}

export const filterByType = <T extends { type?: CustomerType }>(rows: T[], type: CustomerType | '') =>
  type ? rows.filter((row) => row.type === type) : rows;
