import type { Catalog, CatalogAction } from './catalog-action.js';

export abstract class CatalogRepository {
  abstract get(product?: string): Catalog;
  /** Validates and stores a catalog, replacing the previous one. */
  abstract publish(catalog: Catalog): Catalog;
  abstract find(actionId: string): CatalogAction | undefined;
  abstract updateVerification(actionId: string, verification: CatalogAction['verification']): void;
}
