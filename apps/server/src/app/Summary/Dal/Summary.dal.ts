import { BOX_COST_SQL, LINE_AMOUNT_SQL } from '../../Shared/Helpers/SaleSql.helpers';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BoxClosure, GoodsType, SummaryBreakdown, gradeLabel } from '@seasonal-manager/shared-types';
import { BoxEntity, ExpenseEntity, PaymentEntity, SaleEntity, SeasonEntity } from '../../entities/entities';
import { owedToSupplierSql } from '../../Partners/Supplier/Helpers/Supplier.helpers';
import { SummaryTotals, roundToAgorot } from '../Helpers/Summary.helpers';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';
import { toPaymentRow, todayIsraelAnchor } from '../../Payment/Helpers/Payment.helpers';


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

  private payments(seasonId: number) {
    return this.sales.manager.getRepository(PaymentEntity).find({
      where: { seasonId, userId: currentUserId() }, relations: { customer: true, supplier: true, season: true },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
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
      .select(`COALESCE(SUM(${BOX_COST_SQL}), 0)`, 'goodsCost')
      .where('box.seasonId = :seasonId AND box.userId = :uid AND receipt.type = :regular', { seasonId, uid: currentUserId(), regular: GoodsType.Regular })
      .getRawOne();
    const spoiled = await this.boxes
      .createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .select(`COALESCE(SUM(${BOX_COST_SQL}), 0)`, 'loss')
      .where('box.seasonId = :seasonId AND box.userId = :uid AND box.closedAs = :closed AND receipt.type = :regular', { seasonId, uid: currentUserId(), closed: BoxClosure.Spoiled, regular: GoodsType.Regular })
      .getRawOne();
    const spent = await this.expenses.createQueryBuilder('expense').select('COALESCE(SUM(expense.amount), 0)', 'total').where('expense.seasonId = :seasonId AND expense.userId = :uid', { seasonId, uid: currentUserId() }).getRawOne();
    const legacy = await this.sales.manager.getRepository(PaymentEntity).createQueryBuilder('payment')
      .select('payment.direction', 'direction').addSelect('COUNT(*)', 'count').addSelect('COALESCE(SUM(payment.amount), 0)', 'amount')
      .where('payment.userId = :uid AND payment.seasonId IS NULL', { uid: currentUserId() }).groupBy('payment.direction').getRawMany();
    const unassigned = (direction: string) => legacy.find((p) => p.direction === direction);
    const unassignedPayments = {
      receivedCount: Number(unassigned('from_customer')?.count ?? 0), receivedAmount: roundToAgorot(Number(unassigned('from_customer')?.amount ?? 0)),
      deliveredCount: Number(unassigned('to_supplier')?.count ?? 0), deliveredAmount: roundToAgorot(Number(unassigned('to_supplier')?.amount ?? 0)),
    };
    const payments = await this.payments(seasonId);
    const sum = (direction: string) => payments.filter((p) => p.direction === direction).reduce((total, p) => total + p.amount, 0);
    return { unassignedPayments, paymentsReceived: sum('from_customer'), paymentsDelivered: sum('to_supplier'), revenue: Number(sales.revenue), goodsCost: Number(bought.goodsCost), consignmentOwed: Number(sales.consignmentOwed), expenses: Number(spent.total), spoilageLoss: Number(spoiled.loss) };
  }

  private goodsLines(seasonId: number, closedOnly: boolean) {
    const query = this.boxes
      .createQueryBuilder('box')
      .innerJoin('box.goodsReceipt', 'receipt')
      .innerJoin('box.product', 'product')
      .innerJoin('receipt.supplier', 'supplier')
      .select('receipt.id', 'receiptId')
      .addSelect("(EXTRACT(EPOCH FROM date_trunc('day', to_timestamp(receipt.\"receivedAt\"/1000.0) AT TIME ZONE 'Asia/Jerusalem'))*1000)::bigint", 'date')
      .addSelect('supplier.name', 'supplierName')
      .addSelect('product.name', 'productName')
      .addSelect('product.grade', 'grade')
      .addSelect('receipt.unitCost', 'unitCost')
      .addSelect('SUM(box.itemCount)', 'itemCount')
      .addSelect(`SUM(${BOX_COST_SQL})`, 'amount')
      .where('box.seasonId = :seasonId AND box.userId = :uid AND receipt.type = :regular', { seasonId, uid: currentUserId(), regular: GoodsType.Regular })
      .groupBy('receipt.id')
      .addGroupBy('receipt.receivedAt')
      .addGroupBy('supplier.name')
      .addGroupBy('product.id')
      .addGroupBy('product.name')
      .addGroupBy('product.grade')
      .addGroupBy('receipt.unitCost')
      .orderBy('receipt.receivedAt', 'DESC')
      .addOrderBy('receipt.id', 'DESC');
    if (closedOnly) query.andWhere('box.closedAs = :spoiled', { spoiled: BoxClosure.Spoiled });
    return query.getRawMany();
  }

  async breakdown(seasonId: number): Promise<SummaryBreakdown> {
    const saleRows = await this.sales
      .createQueryBuilder('sale')
      .innerJoin('sale.box', 'box')
      .innerJoin('box.product', 'product')
      .innerJoin('box.goodsReceipt', 'receipt')
      .innerJoin('receipt.supplier', 'supplier')
      .innerJoin('sale.customer', 'customer')
      .select('sale.id', 'id')
      .addSelect("(EXTRACT(EPOCH FROM date_trunc('day', to_timestamp(sale.\"createdAt\"/1000.0) AT TIME ZONE 'Asia/Jerusalem'))*1000)::bigint", 'date')
      .addSelect('customer.name', 'customerName')
      .addSelect('product.name', 'productName')
      .addSelect('product.grade', 'grade')
      .addSelect('supplier.name', 'supplierName')
      .addSelect('sale.quantity', 'quantity')
      .addSelect('COALESCE(sale.overridePrice, product.basePrice)', 'unitPrice')
      .addSelect(LINE_AMOUNT_SQL, 'amount')
      .addSelect('receipt.type', 'type')
      .addSelect('receipt.consignmentPercent', 'percent')
      .where("sale.seasonId = :seasonId AND sale.userId = :uid AND sale.status != 'draft'", { seasonId, uid: currentUserId() })
      .orderBy('sale.createdAt', 'DESC')
      .addOrderBy('sale.id', 'DESC')
      .getRawMany();
    const toGoods = (r: Record<string, string>) => ({
      receiptId: Number(r['receiptId']),
      date: Number(r['date']),
      supplierName: r['supplierName'],
      productName: r['grade'] ? `${r['productName']} - ${gradeLabel(r['grade'])}` : r['productName'],
      itemCount: Number(r['itemCount']),
      unitCost: Number(r['unitCost']),
      amount: roundToAgorot(Number(r['amount'])),
    });
    const expenseRows = await this.expenses.find({ where: { seasonId, userId: currentUserId() }, order: { spentAt: 'DESC', id: 'DESC' } });
    return {
      payments: (await this.payments(seasonId)).map((p) => toPaymentRow(p, todayIsraelAnchor())),
      sales: saleRows.map((r) => {
        const consignment = r.type === GoodsType.Consignment;
        const amount = Number(r.amount);
        return {
          id: Number(r.id),
          date: Number(r.date),
          customerName: r.customerName,
          productName: r.grade ? `${r.productName} - ${gradeLabel(r.grade)}` : r.productName,
          supplierName: r.supplierName,
          quantity: Number(r.quantity),
          unitPrice: Number(r.unitPrice),
          amount: roundToAgorot(amount),
          consignmentPercent: consignment ? Number(r.percent) : null,
          owedAmount: consignment ? roundToAgorot((amount * Number(r.percent)) / 100) : 0,
        };
      }),
      goods: (await this.goodsLines(seasonId, false)).map(toGoods),
      spoilage: (await this.goodsLines(seasonId, true)).map(toGoods),
      expenses: expenseRows.map((e) => ({ id: e.id, description: e.description, date: e.spentAt, amount: roundToAgorot(e.amount) })),
    };
  }
}
