import { LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxClosure, GoodsType } from '@seasonal-manager/shared-types';
import { BoxEntity, ExpenseEntity, SaleEntity, SeasonEntity } from '../../entities/entities';
import { owedToSupplierSql } from '../../Partners/Supplier/Helpers/Supplier.helpers';
import { SummaryTotals } from '../Helpers/Summary.helpers';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';


@Injectable()
export class SummaryDal {
  constructor(
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(ExpenseEntity) private readonly expenses: Repository<ExpenseEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  seasonExists(id: number) {
    return this.seasons.existsBy({ id, userId: currentUserId() });
  }

  async totals(seasonId: number): Promise<SummaryTotals> {
    const sales = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select(`COALESCE(SUM(${LINE_AMOUNT_SQL}), 0)`, 'revenue')
      .addSelect(`COALESCE(SUM(${owedToSupplierSql(LINE_AMOUNT_SQL)}) FILTER (WHERE receipt.type = :consignment), 0)`, 'consignmentOwed')
      .where("sale.seasonId = :seasonId AND sale.userId = :uid AND sale.status != 'draft'", { seasonId, uid: currentUserId() })
      .setParameter('consignment', GoodsType.Consignment)
      .getRawOne();
    const bought = await this.boxes
      .createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('COALESCE(SUM(box.itemCount * receipt.unitCost), 0)', 'goodsCost')
      .where('box.seasonId = :seasonId AND box.userId = :uid AND receipt.type = :regular', { seasonId, uid: currentUserId(), regular: GoodsType.Regular })
      .getRawOne();
    const spoiled = await this.boxes
      .createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select('COALESCE(SUM(box.itemCount * receipt.unitCost), 0)', 'loss')
      .where('box.seasonId = :seasonId AND box.userId = :uid AND box.closedAs = :closed AND receipt.type = :regular', { seasonId, uid: currentUserId(), closed: BoxClosure.Spoiled, regular: GoodsType.Regular })
      .getRawOne();
    const spent = await this.expenses.createQueryBuilder('expense').select('COALESCE(SUM(expense.amount), 0)', 'total').where('expense.seasonId = :seasonId AND expense.userId = :uid', { seasonId, uid: currentUserId() }).getRawOne();
    return { revenue: Number(sales.revenue), goodsCost: Number(bought.goodsCost), consignmentOwed: Number(sales.consignmentOwed), expenses: Number(spent.total), spoilageLoss: Number(spoiled.loss) };
  }
}

