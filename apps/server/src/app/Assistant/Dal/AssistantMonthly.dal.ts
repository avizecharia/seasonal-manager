import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SaleEntity, SeasonEntity } from '../../entities/entities';
import { LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { MonthlySalesRow, monthAnchorOf } from '../Helpers/Assistant.monthly';

/**
 * Monthly-sales reads for the assistant, kept in the Assistant module so the money-contract work
 * in Summary/Customer/Supplier never shares a file with it. The amount itself is always the shared
 * LINE_AMOUNT_SQL fragment - no formula is copied here.
 *
 * Month grouping follows the Summary.goodsLines convention: the sale instant is read in
 * Asia/Jerusalem wall time and truncated; the anchor comes back as wall-midnight-as-UTC ms.
 * A single-month filter compares the truncated wall month to the month DATE computed the same way,
 * never a raw createdAt range against the anchor (that would be off by the Israel offset).
 */
@Injectable()
export class AssistantMonthlyDal {
  constructor(
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  async seasonExists(id: number): Promise<boolean> {
    return await this.seasons.existsBy({ id, userId: currentUserId() });
  }

  async monthlySales(seasonId: number, month: { m: number; y: number } | null): Promise<MonthlySalesRow[]> {
    const monthSql = `date_trunc('month', to_timestamp(sale."createdAt"/1000.0) AT TIME ZONE 'Asia/Jerusalem')`;
    const query = this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .select(`(EXTRACT(EPOCH FROM ${monthSql})*1000)::bigint`, 'monthAnchor')
      .addSelect(`COALESCE(SUM(${LINE_AMOUNT_SQL}), 0)`, 'revenue')
      .addSelect('COUNT(DISTINCT sale."transactionId")', 'transactions')
      .where("sale.seasonId = :seasonId AND sale.userId = :uid AND sale.status != 'draft'", { seasonId, uid: currentUserId() })
      .groupBy(monthSql)
      .orderBy(monthSql, 'ASC');
    if (month) {
      query.andWhere(`${monthSql} = CAST(:monthStart AS date)`, { monthStart: new Date(monthAnchorOf(month.y, month.m)).toISOString().slice(0, 10) });
    }
    const rows = await query.getRawMany();
    return rows.map((r) => ({ monthAnchor: Number(r['monthAnchor']), revenue: Number(r['revenue']), transactions: Number(r['transactions']) }));
  }
}
