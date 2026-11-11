import { Injectable } from '@nestjs/common';
import { InventoryRow, Product, Season, Supplier } from '@seasonal-manager/shared-types';
import { BoxDal } from '../dal/box.dal';
import { CatalogDal } from '../dal/catalog.dal';
import { toInventoryRow } from '../helpers/inventory.helper';

/** Service: לוגיקה של קטלוג ומלאי. פונה ל-DAL בלבד. */
@Injectable()
export class InventoryService {
  constructor(private readonly catalog: CatalogDal, private readonly boxes: BoxDal) {}

  seasons(): Promise<Season[]> {
    return this.catalog.findSeasons();
  }

  suppliers(): Promise<Supplier[]> {
    return this.catalog.findSuppliers() as Promise<Supplier[]>;
  }

  /** מוצרי הקטגוריה של העונה (ריק אם העונה לא קיימת). */
  async productsForSeason(seasonId: number): Promise<Product[]> {
    const season = await this.catalog.findSeason(seasonId);
    if (!season) return [];
    return this.catalog.findProductsByCategory(season.categoryId) as Promise<Product[]>;
  }

  async list(seasonId: number): Promise<InventoryRow[]> {
    return (await this.boxes.findBySeason(seasonId)).map(toInventoryRow);
  }
}
