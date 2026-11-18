import { Category, CreateCategoryInput, CreateSeasonInput, Season } from '@seasonal-manager/shared-types';
import { getJson, postJson } from '@seasonal-manager/client-utils';

export const getSeasons = () => getJson<Season[]>('/api/seasons');

export const getCategories = () => getJson<Category[]>('/api/categories');

export const postCategory = (input: CreateCategoryInput) => postJson<Category>('/api/categories', input);

export const postSeason = (input: CreateSeasonInput) => postJson<Season>('/api/seasons', input);

