import { z } from 'zod';
import { CatalogActionSchema } from './catalog-action.entity';

export const CatalogSchema = z.object({
  product: z.string(),
  generatedAt: z.string().nullable(),
  actions: z.array(CatalogActionSchema),
});

export type Catalog = z.infer<typeof CatalogSchema>;
