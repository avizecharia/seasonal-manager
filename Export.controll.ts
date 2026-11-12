import { Controller, Get } from '@nestjs/common';
import { EXPORT_ROUTE } from '../Route/Export.route';
import { ExportService } from '../Service/Export.servise';

@Controller(EXPORT_ROUTE)
export class ExportController {
  constructor(private readonly service: ExportService) {}

  @Get()
  get() {
    return this.service.get();
  }
}
