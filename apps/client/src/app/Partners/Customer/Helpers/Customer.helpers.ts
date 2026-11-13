import { CUSTOMER_TYPE_LABELS, CreateCustomerInput, CustomerType, UpdateCustomerInput } from '@seasonal-manager/shared-types';

export interface CustomerFormState {
  name: string;
  phone: string;
  email: string;
  type: CustomerType | '';
}

export const emptyCustomerForm: CustomerFormState = { name: '', phone: '', email: '', type: '' };

export const CUSTOMER_TYPES = Object.values(CustomerType).map((value) => ({ value, label: CUSTOMER_TYPE_LABELS[value] }));

export function customerFormToInput({ name, phone, email, type }: CustomerFormState): CreateCustomerInput {
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  return {
    name: name.trim(),
    ...(trimmedPhone ? { phone: trimmedPhone } : {}),
    ...(trimmedEmail ? { email: trimmedEmail } : {}),
    ...(type ? { type } : {}),
  };
}

export const filterByType = <T extends { type?: CustomerType }>(rows: T[], type: CustomerType | '') =>
  type ? rows.filter((row) => row.type === type) : rows;

/** Edit form sends explicit nulls so cleared fields are actually cleared server-side. */
export function customerEditToInput({ name, phone, email, type }: CustomerFormState): UpdateCustomerInput {
  const trimmedPhone = phone.trim();
  const trimmedEmail = email.trim();
  return {
    name: name.trim(),
    phone: trimmedPhone ? trimmedPhone : null,
    email: trimmedEmail ? trimmedEmail : null,
    type: type ? type : null,
  };
}

