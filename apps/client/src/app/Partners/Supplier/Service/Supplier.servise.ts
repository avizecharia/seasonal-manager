import { CreateSupplierInput, UpdateSupplierInput } from '@seasonal-manager/shared-types';
import {
  deleteSupplier, getSettlements, getSupplierDeletePreview, getSuppliers, patchSupplier, patchSupplierNotes, postSupplier, restoreSupplier,
} from '../Dal/Supplier.dal';

export const fetchSuppliers = (includeArchived = false) => getSuppliers(includeArchived);

export const fetchSettlements = (includeArchived = false) => getSettlements(includeArchived);

export const createSupplier = (input: CreateSupplierInput) => postSupplier(input);

export const updateSupplier = (id: number, input: UpdateSupplierInput) => patchSupplier(id, input);

export const fetchSupplierDeletePreview = (id: number) => getSupplierDeletePreview(id);

export const removeSupplier = (id: number) => deleteSupplier(id);

export const restoreArchivedSupplier = (id: number) => restoreSupplier(id);

export const saveSupplierNotes = (id: number, notes: string | null) => patchSupplierNotes(id, notes);
