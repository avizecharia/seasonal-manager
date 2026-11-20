import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { gradeLabel, speciesLabel } from '@seasonal-manager/shared-types';
import { BoxEntity, SeasonEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { LowStockRow } from '../Helpers/Assistant.lowstock';

/**
 * Low-stock aggregate for the assistant, kept in the Assistant module so Inventory's own
 * queries never share a file with it. One row per product that has at least one box in the
 * season: never-stocked products are not eligible, stocked-then-exhausted products report 0.
 *
 * availableBoxes counts sellable cartons, not units: a box is excluded when it is closed
 * (box."closedAs" set) or claimed by a non-draft sale row - an active pre-order is a
 * reservation and any other non-draft sale is a sold carton. Cancelled sales are archived
 * and deleted (Sale.dal archiveCancelled), so a cancelled reservation returns the carton to
 * availability automatically; drafts never claim a carton.
 *
 * A row is returned only when availableBoxes <= the product's alertThreshold (inclusive; the
 * default 0 alerts only when sold out), matching the LowStockFetcher contract in
 * Assistant.lowstock.ts, which re-checks the condition render-side and drops violations.
 */
@Injectable()
export class AssistantLowStockDal {
  constructor(
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  async seasonExists(id: number): Promise<boolean> {
    return await this.seasons.existsBy({ id, userId: currentUserId() });
  }

  async lowStock(seasonId: number): Promise<LowStockRow[]> {
    const rows = (await this.boxes.query(
      `SELECT product.id AS "productId", product.name AS "productName", product.species, product.grade,
              COUNT(DISTINCT box.id) FILTER (WHERE box."closedAs" IS NULL AND sold.id IS NULL) AS "availableBoxes",
              COALESCE(product."alertThreshold", 0) AS threshold
       FROM "box" box
       JOIN "product" product ON product.id = box."productId"
       LEFT JOIN "sale" sold ON sold."boxId" = box.id AND sold.status != 'draft' AND sold."userId" = $2
       WHERE box."seasonId" = $1 AND box."userId" = $2
       GROUP BY product.id, product.name, product.species, product.grade, product."alertThreshold"
       HAVING COUNT(DISTINCT box.id) FILTER (WHERE box."closedAs" IS NULL AND sold.id IS NULL) <= COALESCE(product."alertThreshold", 0)`,
      [seasonId, currentUserId()],
    )) as { productName: string; species: string | null; grade: string | null; availableBoxes: string; threshold: string | number }[];
    return rows.map((r) => ({
      productName: r.productName,
      speciesLabel: speciesLabel(r.species) ?? null,
      gradeLabel: gradeLabel(r.grade) ?? null,
      availableBoxes: Number(r.availableBoxes),
      threshold: Number(r.threshold),
    }));
  }
}
