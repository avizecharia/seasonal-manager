import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CreateCategoryInput, createCategorySchema } from '@seasonal-manager/shared-types';
import { JoiValidationPipe } from '../../Shared/Helpers/JoiValidation.pipe';
import { CATEGORY_ROUTE } from '../Route/Category.route';
import { CategoryService } from '../Service/Category.servise';

@Controller(CATEGORY_ROUTE)
export class CategoryController {
  constructor(private readonly service: CategoryService) {}

  @Get()
  list() {
    return this.service.list();
  }

  @Post()
  @HttpCode(201)
  create(@Body(new JoiValidationPipe(createCategorySchema)) body: CreateCategoryInput) {
    return this.service.create(body);
  }
}
