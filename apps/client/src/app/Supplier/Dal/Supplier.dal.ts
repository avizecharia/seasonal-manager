import { Supplier } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getSuppliers = () => getJson<Supplier[]>('/api/suppliers');
