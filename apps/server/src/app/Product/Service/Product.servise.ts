import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateProductInput, ProductRow, UpdateProductInput } from '@seasonal-manager/shared-types';
import { SeasonDal } from '../../Season/Dal/Season.dal';
import { ProductDal } from '../Dal/Product.dal';
import { toProductRow } from '../Helpers/Product.helpers';

@Injectable()
export class ProductService {
  constructor(private readonly dal: ProductDal, private readonly seasons: SeasonDal) {}

  async forSeason(seasonId: number, supplierId?: number): Promise<ProductRow[]> {
    const season = await this.seasons.findById(seasonId);
    if (!season) return [];
    return (await this.dal.findByCategory(season.categoryId, supplierId)).map(toProductRow);
  }

  async create(input: CreateProductInput): Promise<ProductRow> {
    const season = await this.seasons.findById(input.seasonId);
    if (!season) throw new NotFoundException('העונה לא נמצאה');
    if (!(await this.dal.supplierExists(input.supplierId))) throw new NotFoundException('הספק לא נמצא');

    const identity = { categoryId: season.categoryId, supplierId: input.supplierId, name: input.name, species: input.species, grade: input.grade };
    if (await this.dal.existsSame(identity)) throw new BadRequestException('המוצר כבר קיים אצל הספק הזה');

    const saved = await this.dal.create({ ...identity, moisture: input.moisture, basePrice: input.basePrice });
    return toProductRow(await this.dal.findWithSupplier(saved.id));
  }

  async update(id: number, input: UpdateProductInput): Promise<ProductRow> {
    if (!(await this.dal.exists(id))) throw new NotFoundException('המוצר לא נמצא');
    await this.dal.update(id, input);
    return toProductRow(await this.dal.findWithSupplier(id));
  }
}
