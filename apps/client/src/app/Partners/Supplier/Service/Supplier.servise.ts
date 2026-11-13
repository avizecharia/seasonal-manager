import { CreateSupplierInput } from '@seasonal-manager/shared-types';
import { getSettlements, getSuppliers, postSupplier } from '../Dal/Supplier.dal';

export const fetchSuppliers = () => getSuppliers();

export const fetchSettlements = () => getSettlements();

export const createSupplier = (input: CreateSupplierInput) => postSupplier(input);
