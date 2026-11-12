import { CreateProductInput, Product, gradeLabel, speciesLabel } from '@seasonal-manager/shared-types';

export const productLabel = (p: Product) => (p.grade ? `${p.name} - ${gradeLabel(p.grade)}` : p.name);

export interface Option {
  value: string;
  label: string;
}

const toOptions = (values: (string | undefined)[], label: (v: string) => string): Option[] =>
  [...new Set(values.filter((v): v is string => Boolean(v)))].map((value) => ({ value, label: label(value) }));

export const speciesOptions = (products: Product[]) => toOptions(products.map((p) => p.species), (v) => speciesLabel(v) ?? v);

export interface ProductFormState {
  supplierId: string;
  name: string;
  species: string;
  grade: string;
  carryOver: boolean;
  basePrice: string;
}

export const emptyProductForm: ProductFormState = { supplierId: '', name: '', species: '', grade: '', carryOver: true, basePrice: '' };

export function productFormToInput(seasonId: number, form: ProductFormState): CreateProductInput {
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    name: form.name.trim(),
    species: form.species.trim() || undefined,
    grade: form.grade.trim() || undefined,
    carryOver: form.carryOver,
    basePrice: form.basePrice.trim() === '' ? NaN : Number(form.basePrice),
  };
}
