import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { CreateExpenseInput } from '@seasonal-manager/shared-types';
import { ExpenseEntity, SeasonEntity } from '../../entities/entities';
import { currentUserId } from '../../Shared/Tenant/Tenant.helpers';

@Injectable()
export class ExpenseDal {
  constructor(
    @InjectRepository(ExpenseEntity) private readonly expenses: Repository<ExpenseEntity>,
    @InjectRepository(SeasonEntity) private readonly seasons: Repository<SeasonEntity>,
  ) {}

  findSeason(id: number) {
    return this.seasons.findOneBy({ id, userId: currentUserId() });
  }

  async findPreviousSeason(seasonId: number) {
    const current = await this.findSeason(seasonId);
    return current ? this.seasons.findOneBy({ categoryId: current.categoryId, year: current.year - 1, userId: currentUserId() }) : null;
  }

  findBySeason(seasonId: number) {
    return this.expenses.find({ where: { seasonId, userId: currentUserId() }, order: { spentAt: 'DESC', id: 'DESC' } });
  }

  findByIds(ids: number[]) {
    return this.expenses.find({ where: { id: In(ids), userId: currentUserId() }, order: { spentAt: 'ASC', id: 'ASC' } });
  }

  findAlreadyCarried(seasonId: number) {
    return this.expenses.find({ where: { seasonId, userId: currentUserId() }, select: { carriedFromId: true } });
  }

  create(input: CreateExpenseInput) {
    return this.expenses.save(this.expenses.create({ ...input, userId: currentUserId() }));
  }

  createMany(items: { seasonId: number; description: string; amount: number; spentAt: string; carriedFromId: number }[]) {
    return this.expenses.save(items.map((item) => this.expenses.create({ ...item, userId: currentUserId() })));
  }
}
