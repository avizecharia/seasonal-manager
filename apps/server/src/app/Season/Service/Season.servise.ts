import { Injectable } from '@nestjs/common';
import { Season } from '@seasonal-manager/shared-types';
import { SeasonDal } from '../Dal/Season.dal';

@Injectable()
export class SeasonService {
  constructor(private readonly dal: SeasonDal) {}

  list(): Promise<Season[]> {
    return this.dal.findAll();
  }
}
