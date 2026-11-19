import type { CreateCustomerInput } from './domain';
export interface CustomerSaveReview {
  confirmationId: string;
  fingerprint: string;
  revision: number;
  expiresAt: number;
  fields: Pick<CreateCustomerInput, 'name' | 'phone' | 'email'>;
}
export interface CustomerSaveReceipt { customerId: number; name: string; }
export interface CustomerSaveRecovery { available: boolean; mode?: 'disabled'|'local_confirmation'|'managed_dev_confirmation'; receipt?: CustomerSaveReceipt; }
