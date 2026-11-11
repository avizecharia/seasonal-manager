import { idParamSchema, productQuerySchema, seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from './JoiValidation.pipe';

export const seasonQuery = new JoiValidationPipe(seasonIdQuerySchema, 'seasonId חייב להיות מספר שלם חיובי');

export const idParam = new JoiValidationPipe(idParamSchema, 'מזהה חייב להיות מספר שלם חיובי');
export const productQuery = new JoiValidationPipe(productQuerySchema, 'seasonId ו-supplierId חייבים להיות מספרים שלמים חיוביים');
