import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Not, Repository } from 'typeorm';
import { BoxClosure } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity, SeasonEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class ClosingDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  static inTransaction(m: EntityManager): ClosingDal {
    if (!m.queryRunner?.isTransactionActive) throw new Error('active_transaction_required');
    const dal = new ClosingDal(m.connection, m.getRepository(BoxEntity), m.getRepository(SaleEntity), m.getRepository(SeasonEntity));
    dal.transactionManager = m;
    return dal;
  }

  private transactionManager?: EntityManager;

  findSeason(id: number) {
    return this.seasons.findOne({ where: { id, userId: currentUserId() }, relations: { category: true } });
  }

  findNextSeason(season: SeasonEntity) {
    return this.seasons.findOneBy({ categoryId: season.categoryId, year: season.year + 1, userId: currentUserId() });
  }

  async findOpenBoxes(seasonId: number) {
    const sold = new Set((await this.sales.find({ where: { seasonId, userId: currentUserId() }, select: { boxId: true } })).map((s) => s.boxId));
    const all = await this.boxes.find({
      where: { seasonId, userId: currentUserId() },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
    return all.filter((box) => !sold.has(box.id) && !box.closedAs);
  }

  async closingOutcome(seasonId: number) {
    const closed = await this.boxes.find({ where: { seasonId, userId: currentUserId(), closedAs: Not(IsNull()) }, relations: { goodsReceipt: true } });
    return {
      closed,
      kept: await this.boxes.count({ where: { goodsReceipt: { seasonId }, seasonId: Not(seasonId), userId: currentUserId() } }),
    };
  }

  apply(plan: { seasonId: number; keepIds: number[]; spoilIds: number[]; discardIds: number[]; nextSeason: SeasonEntity | Partial<SeasonEntity> | null }) {
    const work = async (m: EntityManager) => {
      const ids = [...new Set([...plan.keepIds, ...plan.spoilIds, ...plan.discardIds])].sort((a,b) => a-b);
      if (ids.length) {
        const boxes = await m.find(BoxEntity, { where: { id: In(ids), userId: currentUserId() }, order: {id: 'ASC'}, lock: {mode: 'pessimistic_write'} });
        // Read claims only AFTER acquiring locks, including claims committed while waiting.
        // Closing has always excluded every sale status, including business Draft.
        const claimed = await m.exists(SaleEntity, {where: {boxId: In(ids), userId: currentUserId()}});
        if (boxes.length !== ids.length || claimed || boxes.some(b => b.seasonId !== plan.seasonId || b.closedAs))
          throw new BadRequestException('חלק מהקרטונים אינם פתוחים לסגירה (נמכרו, הוצאו כבר או שאינם בעונה)');
      }
      const next = plan.nextSeason && (plan.nextSeason.id ? (plan.nextSeason as SeasonEntity) : await m.save(SeasonEntity, { ...plan.nextSeason, userId: currentUserId() }));
      if (plan.keepIds.length && next) await m.update(BoxEntity, { id: In(plan.keepIds), userId: currentUserId() }, { seasonId: next.id });
      if (plan.spoilIds.length) await m.update(BoxEntity, { id: In(plan.spoilIds), userId: currentUserId() }, { closedAs: BoxClosure.Spoiled });
      if (plan.discardIds.length) await m.update(BoxEntity, { id: In(plan.discardIds), userId: currentUserId() }, { closedAs: BoxClosure.Discarded });
      return next;
    };
    return this.transactionManager ? work(this.transactionManager) : this.ds.transaction(work);
  }
}
