import { Season } from '@seasonal-manager/shared-types';
import { dayInputToMs } from '@seasonal-manager/client-utils';
import { getCategories, getSeasons, postCategory, postSeason } from './Season.dal';
import { NewSeasonForm } from '../../Helpers/Season/Season.helpers';

export const fetchSeasons = () => getSeasons();

export async function createSeasonWithCategory(form: NewSeasonForm): Promise<Season> {
  const name = form.category.trim();
  const existing = (await getCategories()).find((c) => c.name === name);
  const category = existing ?? (await postCategory({ name }));
  return postSeason({ categoryId: category.id, year: Number(form.year), startDate: dayInputToMs(form.startDate), endDate: dayInputToMs(form.endDate) });
}
