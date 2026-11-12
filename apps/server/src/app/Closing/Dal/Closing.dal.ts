import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { BoxClosure } from '@seasonal-manager/shared-types';
import { BoxEntity, SaleEntity, SeasonEntity } from '../../entities/entities';

@Injectable()
export class ClosingDal {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    @InjectRepository(BoxEntity) private readonly boxes: Repository<BoxEntity>,
    @InjectRepository(SaleEntity) private readonly sales: Repository<SaleEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  findSeason(id: number) {
    return this.seasons.findOne({ where: { id }, relations: { category: true } });
  }

  findNextSeason(season: SeasonEntity) {
    return this.seasons.findOneBy({ categoryId: season.categoryId, year: season.year + 1 });
  }

  async findOpenBoxes(seasonId: number) {
    const sold = new Set((await this.sales.find({ where: { seasonId }, select: { boxId: true } })).map((s) => s.boxId));
    const all = await this.boxes.find({
      where: { seasonId },
      relations: { product: true, goodsReceipt: { supplier: true } },
      order: { id: 'ASC' },
    });
    return all.filter((box) => !sold.has(box.id) && !box.closedAs);
  }

  apply(plan: { keepIds: number[]; spoilIds: number[]; discardIds: number[]; nextSeason: SeasonEntity | Partial<SeasonEntity> | null }) {
    return this.ds.transaction(async (m) => {
      const next = plan.nextSeason && (plan.nextSeason.id ? (plan.nextSeason as SeasonEntity) : await m.save(SeasonEntity, plan.nextSeason));
      if (plan.keepIds.length && next) await m.update(BoxEntity, { id: In(plan.keepIds) }, { seasonId: next.id });
      if (plan.spoilIds.length) await m.update(BoxEntity, { id: In(plan.spoilIds) }, { closedAs: BoxClosure.Spoiled });
      if (plan.discardIds.length) await m.update(BoxEntity, { id: In(plan.discardIds) }, { closedAs: BoxClosure.Discarded });
      return next;
    });
  }
}
