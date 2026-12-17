import { z } from 'zod';
import { CatalogActionSchema } from './catalog-action.entity.js';

export const CatalogSchema = z.object({
  product: z.string(),
  generatedAt: z.string().nullable(),
  actions: z.array(CatalogActionSchema),
});

export type Catalog = z.infer<typeof CatalogSchema>;
