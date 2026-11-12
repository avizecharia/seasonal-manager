import { Injectable } from '@nestjs/common';
import { BusinessBackup } from '@seasonal-manager/shared-types';
import { ExportDal } from '../Dal/Export.dal';
import { toBackup } from '../Helpers/Export.helpers';

@Injectable()
export class ExportService {
  constructor(private readonly dal: ExportDal) {}

  async get(): Promise<BusinessBackup> {
    return toBackup(await this.dal.all());
  }
}
