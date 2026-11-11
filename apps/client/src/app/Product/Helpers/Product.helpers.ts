import { GRADE_LABELS, Product } from '@seasonal-manager/shared-types';

export const productLabel = (p: Product) => (p.grade ? `${p.name} - ${GRADE_LABELS[p.grade]}` : p.name);
