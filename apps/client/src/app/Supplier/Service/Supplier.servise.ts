import { getSettlements, getSuppliers } from '../Dal/Supplier.dal';

export const fetchSuppliers = () => getSuppliers();

export const fetchSettlements = () => getSettlements();
