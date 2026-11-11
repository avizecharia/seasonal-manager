import { seasonIdQuerySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from './JoiValidation.pipe';

export const seasonQuery = new JoiValidationPipe(seasonIdQuerySchema, 'seasonId חייב להיות מספר שלם חיובי');
