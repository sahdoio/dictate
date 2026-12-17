import { z } from 'zod';

export const ParamLocation = z.enum(['path', 'query', 'body']);

export const CatalogActionSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/, 'snake_case id'),
  product: z.string(),
  name: z.string().min(1),
  description: z.string().min(1),
  category: z.string().min(1),
  classification: z.enum(['public', 'private', 'both']),
  auth: z.object({ type: z.enum(['api_key', 'session']) }),
  input: z.record(z.string(), z.unknown()),
  output: z.record(z.string(), z.unknown()).nullable(),
  transport: z.object({
    method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
    baseUrl: z.string().url(),
    path: z.string().startsWith('/'),
    /** Where each input property goes in the HTTP request. */
    params: z.array(z.object({ name: z.string(), in: ParamLocation })),
    /** Fixed body fields merged under the agent's arguments (used by private actions). */
    bodyDefaults: z.record(z.string(), z.unknown()).optional(),
  }),
  sources: z.array(z.object({ kind: z.enum(['openapi', 'docs', 'ui_capture']), ref: z.string() })).min(1),
  verification: z.object({
    status: z.enum(['documented', 'observed', 'reproduced']),
    evidence: z.string().optional(),
    verifiedAt: z.string().optional(),
    note: z.string().optional(),
  }),
  enabled: z.boolean(),
  disabledReason: z.string().optional(),
});

export type CatalogAction = z.infer<typeof CatalogActionSchema>;

export const CatalogSchema = z.object({
  product: z.string(),
  generatedAt: z.string().nullable(),
  actions: z.array(CatalogActionSchema),
});

export type Catalog = z.infer<typeof CatalogSchema>;
