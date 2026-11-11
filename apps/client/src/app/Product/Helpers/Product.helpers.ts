import { CreateProductInput, GRADE_LABELS, Grade, Product, SPECIES_LABELS, Species } from '@seasonal-manager/shared-types';

export const productLabel = (p: Product) => (p.grade ? `${p.name} - ${GRADE_LABELS[p.grade]}` : p.name);

export interface Option<T extends string> {
  value: T;
  label: string;
}

const toOptions = <T extends string>(labels: Record<T, string>): Option<T>[] =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));

export const SPECIES_OPTIONS = toOptions<Species>(SPECIES_LABELS);
export const GRADE_OPTIONS = toOptions<Grade>(GRADE_LABELS);

export interface ProductFormState {
  supplierId: string;
  name: string;
  species: Species | '';
  grade: Grade | '';
  basePrice: string;
}

export const emptyProductForm: ProductFormState = { supplierId: '', name: '', species: '', grade: '', basePrice: '' };

export function productFormToInput(seasonId: number, form: ProductFormState): CreateProductInput {
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    name: form.name.trim(),
    species: form.species || undefined,
    grade: form.grade || undefined,
    basePrice: form.basePrice.trim() === '' ? NaN : Number(form.basePrice),
  };
}
