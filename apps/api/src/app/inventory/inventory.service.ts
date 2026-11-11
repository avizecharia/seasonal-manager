import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GRADE_LABELS, InventoryRow, Product, Season, Supplier } from '@seasonal-manager/shared-types';
import { BoxEntity, ProductEntity, SeasonEntity, SupplierEntity } from '../entities/entities';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SeasonEntity) private readonly seasonRepo: Repository<SeasonEntity>,
    @InjectRepository(SupplierEntity) private readonly supplierRepo: Repository<SupplierEntity>,
    @InjectRepository(ProductEntity) private readonly productRepo: Repository<ProductEntity>,
  ) {}

  seasons(): Promise<Season[]> {
    return this.seasonRepo.find({ order: { id: 'ASC' } });
  }

  suppliers(): Promise<Supplier[]> {
    return this.supplierRepo.find({ order: { name: 'ASC' }, select: { id: true, name: true, phone: true } }) as Promise<Supplier[]>;
  }

  /** מוצרי הקטגוריה של העונה. */
  async productsForSeason(seasonId: number): Promise<Product[]> {
    const season = await this.seasonRepo.findOne({ where: { id: seasonId } });
    if (!season) return [];
    return this.productRepo.find({ where: { categoryId: season.categoryId }, order: { id: 'ASC' } }) as Promise<Product[]>;
  }

  async list(seasonId = 1): Promise<InventoryRow[]> {
    const rows = await this.boxes.find({
      where: { seasonId },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
    return rows.map((box) => ({
      boxId: box.id,
      productName: box.product.name,
      gradeLabel: box.product.grade ? GRADE_LABELS[box.product.grade] : undefined,
      itemCount: box.itemCount,
      goodsType: box.goodsReceipt.type,
      supplierName: box.goodsReceipt.supplier.name,
    }));
  }
}
