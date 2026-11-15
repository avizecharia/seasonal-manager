import { CUSTOMER_TYPE_LABELS, CreateCustomerInput, CustomerType, UpdateCustomerInput } from '@seasonal-manager/shared-types';
import { formatMoney } from '@seasonal-manager/client-utils';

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


/** Positive balance = charges minus payments still owed by the customer; negative = the customer paid more. */
export const formatCustomerBalance = (balance: number): string =>
  balance > 0 ? `נותר לתשלום: ${formatMoney(balance)}` : balance < 0 ? `יתרת זכות: ${formatMoney(-balance)}` : formatMoney(0);
