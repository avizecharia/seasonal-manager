import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { ConflictException, Injectable } from '@nestjs/common';
import { CreateSeasonInput, Season } from '@seasonal-manager/shared-types';
import { SeasonDal } from '../Dal/Season.dal';

@Injectable()
export class SeasonService {
  constructor(private readonly dal: SeasonDal) {}

  list(): Promise<Season[]> {
    return this.dal.findAll();
  }

  async create(input: CreateSeasonInput): Promise<Season> {
    const category = ensureOwned(await this.dal.findCategory(input.categoryId), 'הקטגוריה לא נמצאה');
    if (await this.dal.seasonExists(input.categoryId, input.year)) throw new ConflictException('כבר קיימת עונה לקטגוריה הזו בשנה הזו');
    return this.dal.create({ ...input, name: `${category.name} ${input.year}`, active: true });
  }
}
