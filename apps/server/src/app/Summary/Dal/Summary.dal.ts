import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GoodsType } from '@seasonal-manager/shared-types';
import { ExpenseEntity, SaleEntity, SeasonEntity } from '../../entities/entities';
import { owedToSupplierSql } from '../../Supplier/Helpers/Supplier.helpers';
import { SummaryTotals } from '../Helpers/Summary.helpers';

const lineAmount = 'sale.quantity * COALESCE(sale.overridePrice, product.basePrice)';

@Injectable()
export class SummaryDal {
  constructor(
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(ExpenseEntity) private readonly expenses: Repository<ExpenseEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  seasonExists(id: number) {
    return this.seasons.existsBy({ id });
  }

  async totals(seasonId: number): Promise<SummaryTotals> {
    const sales = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select(`COALESCE(SUM(${lineAmount}), 0)`, 'revenue')
      .addSelect(`COALESCE(SUM(sale.quantity * receipt.unitCost) FILTER (WHERE receipt.type = :regular), 0)`, 'goodsCost')
      .addSelect(`COALESCE(SUM(${owedToSupplierSql(lineAmount)}) FILTER (WHERE receipt.type = :consignment), 0)`, 'consignmentOwed')
      .where('sale.seasonId = :seasonId', { seasonId })
      .setParameters({ regular: GoodsType.Regular, consignment: GoodsType.Consignment })
      .getRawOne();
    const spent = await this.expenses.createQueryBuilder('expense').select('COALESCE(SUM(expense.amount), 0)', 'total').where('expense.seasonId = :seasonId', { seasonId }).getRawOne();
    return { revenue: Number(sales.revenue), goodsCost: Number(sales.goodsCost), consignmentOwed: Number(sales.consignmentOwed), expenses: Number(spent.total) };
  }
}
