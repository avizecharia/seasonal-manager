import { CreateSupplierInput, Supplier, SupplierSettlement } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '../../Shared/Dal/Http';

export const getSuppliers = () => getJson<Supplier[]>('/api/suppliers');

export const getSettlements = () => getJson<SupplierSettlement[]>('/api/suppliers/settlements');

export const postSupplier = (input: CreateSupplierInput) => postJson<Supplier>('/api/suppliers', input);
