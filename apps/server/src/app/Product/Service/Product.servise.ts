import { ensureOwned } from '../../Shared/Helpers/Ownership.helpers';
import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateProductInput, DeletePreview, DeleteResult, ProductBuyers, ProductRow, UpdateProductInput } from '@seasonal-manager/shared-types';
import { SeasonDal } from '../../Season/Dal/Season.dal';
import { ProductDal } from '../Dal/Product.dal';
import { toProductBuyers, toProductRow } from '../Helpers/Product.helpers';

@Injectable()
export class ProductService {
  constructor(private readonly dal: ProductDal, private readonly seasons: SeasonDal) {}

  async forSeason(seasonId: number, supplierId?: number, includeArchived = false): Promise<ProductRow[]> {
    const season = await this.seasons.findById(seasonId);
    if (!season) return [];
    return (await this.dal.findByCategory(season.categoryId, supplierId, includeArchived)).map(toProductRow);
  }

  async setNotes(id: number, notes: string | null): Promise<void> {
    ensureOwned(await this.dal.exists(id), 'המוצר לא נמצא');
    await this.dal.setNotes(id, notes);
  }

  async deletePreview(id: number): Promise<DeletePreview> {
    ensureOwned(await this.dal.exists(id), 'המוצר לא נמצא');
    return this.dal.deletePreview(id);
  }

  async remove(id: number): Promise<DeleteResult> {
    const result = await this.dal.deleteOrArchive(id);
    return ensureOwned(result, 'המוצר לא נמצא');
  }

  async restore(id: number): Promise<void> {
    ensureOwned(await this.dal.exists(id), 'המוצר לא נמצא');
    await this.dal.restore(id);
  }

  async create(input: CreateProductInput): Promise<ProductRow> {
    const season = ensureOwned(await this.seasons.findById(input.seasonId), 'העונה לא נמצאה');
    ensureOwned(await this.dal.supplierExists(input.supplierId), 'הספק לא נמצא');

    const identity = { categoryId: season.categoryId, supplierId: input.supplierId, name: input.name, species: input.species, grade: input.grade };
    if (await this.dal.existsSame(identity)) throw new BadRequestException('המוצר כבר קיים אצל הספק הזה');

    const saved = await this.dal.create({
      ...identity,
      carryOver: input.carryOver ?? true,
      basePrice: input.basePrice,
      purchaseCost: input.purchaseCost ?? null,
      alertThreshold: input.alertThreshold ?? 0,
    });
    return toProductRow(await this.dal.findWithSupplier(saved.id));
  }

  async buyers(id: number, seasonId: number): Promise<ProductBuyers> {
    ensureOwned(await this.dal.exists(id), 'המוצר לא נמצא');
    const season = ensureOwned(await this.seasons.findById(seasonId), 'העונה לא נמצאה');
    const product = await this.dal.findWithSupplier(id);
    return toProductBuyers(product, season.name, await this.dal.buyers(id, seasonId));
  }

  async update(id: number, input: UpdateProductInput): Promise<ProductRow> {
    ensureOwned(await this.dal.exists(id), 'המוצר לא נמצא');
    const current = await this.dal.findWithSupplier(id);
    if (current.archivedAt) throw new BadRequestException('המוצר בארכיון - שחזרו אותו מהארכיון כדי לערוך');
    const identity = {
      categoryId: current.categoryId,
      supplierId: current.supplierId,
      name: input.name ?? current.name,
      species: (input.species === undefined ? current.species : input.species) ?? undefined,
      grade: (input.grade === undefined ? current.grade : input.grade) ?? undefined,
    };
    if (await this.dal.existsSame(identity, id)) throw new BadRequestException('המוצר כבר קיים אצל הספק הזה');
    await this.dal.update(id, input, current.basePrice);
    return toProductRow(await this.dal.findWithSupplier(id));
  }
}

