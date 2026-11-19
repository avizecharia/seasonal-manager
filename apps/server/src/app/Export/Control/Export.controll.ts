import { Controller, Get } from '@nestjs/common';

import { ExportService } from '../Service/Export.servise';

@Controller('export')
export class ExportController {
  constructor(private readonly service: ExportService) {}

  @Get()
  get() {
    return this.service.get();
  }
}
