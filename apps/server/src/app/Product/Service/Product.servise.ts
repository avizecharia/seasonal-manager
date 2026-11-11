import { Injectable } from '@nestjs/common';
import { Product } from '@seasonal-manager/shared-types';
import { SeasonDal } from '../../Season/Dal/Season.dal';
import { ProductDal } from '../Dal/Product.dal';

@Injectable()
export class ProductService {
  constructor(private readonly dal: ProductDal, private readonly seasons: SeasonDal) {}

  async forSeason(seasonId: number): Promise<Product[]> {
    const season = await this.seasons.findById(seasonId);
    if (!season) return [];
    return this.dal.findByCategory(season.categoryId) as Promise<Product[]>;
  }
}
