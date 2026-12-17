import { Injectable } from '@nestjs/common';
import { JsonStore } from '#shared/infra/persistence/json-store.js';
import { CatalogSchema, type Catalog } from '#modules/integrations/domain/catalog.entity.js';
import { type CatalogAction } from '#modules/integrations/domain/catalog-action.entity.js';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository.js';

@Injectable()
export class JsonCatalogRepository extends CatalogRepository {
  private readonly store = new JsonStore<Catalog>('catalog.json');

  get(product = 'brevo'): Catalog {
    const c = this.store.read();
    return c && c.product === product ? c : { product, generatedAt: null, actions: [] };
  }

  publish(catalog: Catalog): Catalog {
    const valid = CatalogSchema.parse(catalog);
    this.store.write(valid);
    return valid;
  }

  find(actionId: string): CatalogAction | undefined {
    return this.store.read()?.actions.find((a) => a.id === actionId);
  }

  updateVerification(actionId: string, verification: CatalogAction['verification']): void {
    const c = this.store.read();
    if (!c) return;
    const a = c.actions.find((x) => x.id === actionId);
    if (!a) return;
    a.verification = verification;
    this.store.write(c);
  }
}
