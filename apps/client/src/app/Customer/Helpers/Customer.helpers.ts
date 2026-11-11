import { CreateCustomerInput } from '@seasonal-manager/shared-types';

export interface CustomerFormState {
  name: string;
  phone: string;
}

export const emptyCustomerForm: CustomerFormState = { name: '', phone: '' };

export function customerFormToInput({ name, phone }: CustomerFormState): CreateCustomerInput {
  const trimmedPhone = phone.trim();
  return trimmedPhone ? { name: name.trim(), phone: trimmedPhone } : { name: name.trim() };
}

export const formatBalance = (balance: number) =>
  balance.toLocaleString('he-IL', { style: 'currency', currency: 'ILS' });
