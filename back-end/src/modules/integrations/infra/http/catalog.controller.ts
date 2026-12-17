import { Controller, Get, Header } from '@nestjs/common';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository.js';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogRepository) {}

  @Get()
  get() {
    return this.catalog.get();
  }

  @Get('export')
  @Header('Content-Type', 'application/json')
  @Header('Content-Disposition', 'attachment; filename="dictate-catalog.json"')
  export() {
    return JSON.stringify(this.catalog.get(), null, 2);
  }
}
