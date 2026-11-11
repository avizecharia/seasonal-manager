import { Season } from '@seasonal-manager/shared-types';
import { getJson } from '../../Shared/Dal/Http';

export const getSeasons = () => getJson<Season[]>('/api/seasons');
