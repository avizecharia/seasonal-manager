import { ConflictException, Injectable } from '@nestjs/common';
import { Category, CreateCategoryInput } from '@seasonal-manager/shared-types';
import { CategoryDal } from '../Dal/Category.dal';
import { toCategory } from '../Helpers/Category.helpers';

@Injectable()
export class CategoryService {
  constructor(private readonly dal: CategoryDal) {}

  async list(): Promise<Category[]> {
    return (await this.dal.findAll()).map(toCategory);
  }

  async create({ name }: CreateCategoryInput): Promise<Category> {
    if (await this.dal.findByName(name)) throw new ConflictException('כבר קיימת קטגוריה בשם הזה');
    return toCategory(await this.dal.create(name));
  }
}
