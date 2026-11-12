import { Category } from '@seasonal-manager/shared-types';
import { ProductCategoryEntity } from '../../entities/entities';

export const toCategory = ({ id, name }: ProductCategoryEntity): Category => ({ id, name });
