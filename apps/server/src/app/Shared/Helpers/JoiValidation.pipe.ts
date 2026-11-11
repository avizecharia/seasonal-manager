import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import * as Joi from 'joi';
import { JOI_OPTIONS, toHebrewErrors } from '@seasonal-manager/shared-types';

@Injectable()
export class JoiValidationPipe implements PipeTransform {
  constructor(private readonly schema: Joi.Schema, private readonly message = 'קלט לא תקין') {}

  transform(value: unknown, _meta: ArgumentMetadata) {
    const { error, value: clean } = this.schema.validate(value ?? {}, JOI_OPTIONS);
    if (error) throw new BadRequestException({ message: this.message, errors: toHebrewErrors(error) });
    return clean;
  }
}
