import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { ObjectSchema } from 'joi';

/** Local copy of the app's Shared JoiValidationPipe (cross-app imports are not wired in this workspace). */
@Injectable()
export class JoiValidationPipe implements PipeTransform {
  constructor(private readonly schema: ObjectSchema) {}

  transform(value: unknown) {
    const { error, value: validated } = this.schema.validate(value, { abortEarly: false, stripUnknown: true });
    if (error) throw new BadRequestException(error.details[0]?.message ?? 'קלט לא תקין');
    return validated;
  }
}
