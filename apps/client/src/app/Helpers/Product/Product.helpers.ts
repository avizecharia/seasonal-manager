import { CreateProductInput, Product, UpdateProductInput, gradeLabel, speciesLabel } from '@seasonal-manager/shared-types';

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
  purchaseCost: string;
  alertThreshold: string;
}

export const emptyProductForm: ProductFormState = { supplierId: '', name: '', species: '', grade: '', carryOver: true, basePrice: '', purchaseCost: '', alertThreshold: '0' };

export function productFormToInput(seasonId: number, form: ProductFormState): CreateProductInput {
  return {
    seasonId,
    supplierId: Number(form.supplierId),
    name: form.name.trim(),
    species: form.species.trim() || undefined,
    grade: form.grade.trim() || undefined,
    carryOver: form.carryOver,
    basePrice: form.basePrice.trim() === '' ? NaN : Number(form.basePrice),
    purchaseCost: form.purchaseCost.trim() === '' ? undefined : Number(form.purchaseCost),
    alertThreshold: form.alertThreshold.trim() === '' ? 0 : Number(form.alertThreshold),
  };
}


export interface ProductEditState {
  name: string;
  species: string;
  grade: string;
  carryOver: boolean;
  basePrice: string;
  purchaseCost: string;
  alertThreshold: string;
}

export const productToEditForm = (p: Product): ProductEditState => ({
  name: p.name,
  species: p.species ?? '',
  grade: p.grade ?? '',
  carryOver: p.carryOver,
  basePrice: p.basePrice == null ? '' : String(p.basePrice),
  purchaseCost: p.purchaseCost == null ? '' : String(p.purchaseCost),
  alertThreshold: String(p.alertThreshold ?? 0),
});

export function editFormToInput(form: ProductEditState): UpdateProductInput {
  return {
    name: form.name.trim(),
    species: form.species.trim() || null,
    grade: form.grade.trim() || null,
    carryOver: form.carryOver,
    basePrice: form.basePrice.trim() === '' ? NaN : Number(form.basePrice),
    purchaseCost: form.purchaseCost.trim() === '' ? null : Number(form.purchaseCost),
    alertThreshold: form.alertThreshold.trim() === '' ? 0 : Number(form.alertThreshold),
  };
}
