import type { OpenApiSource } from '../integration.types.js';

type Json = Record<string, unknown>;
const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const MAX_DESC = 300;
const MAX_DEPTH = 6;

/** A documented operation, normalized into a flat input schema the agent can fill. */
export type ExtractedOperation = {
  operationId: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  baseUrl: string;
  summary: string;
  tag: string;
  sourceUrl: string;
  input: Json;
  output: Json | null;
  params: { name: string; in: 'path' | 'query' | 'body' }[];
};

export async function fetchOpenApi(url: string): Promise<Json> {
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Fetching ${url} returned ${res.status}`);
  return (await res.json()) as Json;
}

/** Resolves local `$ref`s, drops noisy keywords and trims long descriptions so schemas stay small. */
export function simplifySchema(schema: unknown, doc: Json, depth = 0, seen: Set<string> = new Set()): Json {
  if (!schema || typeof schema !== 'object') return {};
  let s = schema as Json;
  if (typeof s.$ref === 'string') {
    const ref = s.$ref;
    if (seen.has(ref) || depth > MAX_DEPTH) return { type: 'object' };
    const target = ref
      .replace(/^#\//, '')
      .split('/')
      .reduce<unknown>((acc, key) => (acc as Json | undefined)?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], doc);
    const extra = { ...s };
    delete extra.$ref;
    return simplifySchema({ ...(target as Json), ...extra }, doc, depth + 1, new Set([...seen, ref]));
  }
  if (depth > MAX_DEPTH) return { type: (s.type as string) ?? 'object' };

  const out: Json = {};
  for (const [key, value] of Object.entries(s)) {
    if (['example', 'examples', 'x-readme', 'xml', 'externalDocs', 'title', 'deprecated'].includes(key)) continue;
    if (key === 'description' && typeof value === 'string') {
      out.description = value.length > MAX_DESC ? `${value.slice(0, MAX_DESC)}…` : value;
    } else if (key === 'properties' && value && typeof value === 'object') {
      out.properties = Object.fromEntries(
        Object.entries(value as Json).map(([k, v]) => [k, simplifySchema(v, doc, depth + 1, seen)]),
      );
    } else if ((key === 'items' || key === 'additionalProperties') && value && typeof value === 'object') {
      out[key] = simplifySchema(value, doc, depth + 1, seen);
    } else if (['oneOf', 'anyOf', 'allOf'].includes(key) && Array.isArray(value)) {
      out[key] = value.map((v) => simplifySchema(v, doc, depth + 1, seen));
    } else {
      out[key] = value;
    }
  }
  return out;
}

function successResponse(op: Json, doc: Json): Json | null {
  const responses = (op.responses ?? {}) as Json;
  const code = Object.keys(responses).find((c) => c.startsWith('2'));
  if (!code) return null;
  const schema = ((responses[code] as Json)?.content as Json | undefined)?.['application/json'] as Json | undefined;
  return schema?.schema ? simplifySchema(schema.schema, doc) : null;
}

/** Turns path/query parameters and a JSON body into one flat object schema. */
function buildInput(op: Json, pathItem: Json, doc: Json) {
  const properties: Json = {};
  const required: string[] = [];
  const params: ExtractedOperation['params'] = [];

  const rawParams = [...((pathItem.parameters as unknown[]) ?? []), ...((op.parameters as unknown[]) ?? [])];
  for (const raw of rawParams) {
    const p = simplifySchema(raw, doc);
    const where = p.in as string;
    if (where !== 'path' && where !== 'query') continue;
    const name = p.name as string;
    properties[name] = { ...simplifySchema(p.schema, doc), ...(p.description ? { description: p.description } : {}) };
    if (p.required || where === 'path') required.push(name);
    params.push({ name, in: where });
  }

  const body = (((op.requestBody as Json | undefined)?.content as Json | undefined)?.['application/json'] as Json | undefined)?.schema;
  if (body) {
    const schema = simplifySchema(body, doc);
    const bodyRequired = Boolean((op.requestBody as Json).required);
    if (schema.properties && typeof schema.properties === 'object') {
      for (const [name, prop] of Object.entries(schema.properties as Json)) {
        if (properties[name]) continue;
        properties[name] = prop;
        params.push({ name, in: 'body' });
      }
      for (const r of (schema.required as string[]) ?? []) if (!required.includes(r)) required.push(r);
    } else {
      properties.body = schema;
      params.push({ name: 'body', in: 'body' });
      if (bodyRequired) required.push('body');
    }
  }

  return { input: { type: 'object', properties, required, additionalProperties: false } as Json, params };
}

export function extractOperations(doc: Json, source: OpenApiSource): ExtractedOperation[] {
  const servers = (doc.servers as { url: string }[] | undefined) ?? [];
  const baseUrl = servers[0]?.url ?? '';
  const out: ExtractedOperation[] = [];

  for (const [path, item] of Object.entries((doc.paths ?? {}) as Json)) {
    const pathItem = item as Json;
    for (const m of METHODS) {
      const op = pathItem[m] as Json | undefined;
      if (!op?.operationId) continue;
      const tags = (op.tags as string[]) ?? [];
      const byTag = source.tags?.some((t) => tags.includes(t)) ?? false;
      const byId = source.operationIds?.includes(op.operationId as string) ?? false;
      if (!byTag && !byId) continue;

      const { input, params } = buildInput(op, pathItem, doc);
      out.push({
        operationId: op.operationId as string,
        method: m.toUpperCase() as ExtractedOperation['method'],
        path,
        baseUrl,
        summary: ((op.summary as string) ?? (op.description as string) ?? '').slice(0, MAX_DESC),
        tag: tags[0] ?? 'general',
        sourceUrl: source.url,
        input,
        output: successResponse(op, doc),
        params,
      });
    }
  }
  return out;
}

/** "contacts_addContactToList" → "add_contact_to_list". Deterministic so IDs are stable across runs. */
export function stableActionId(operationId: string): string {
  const core = operationId.includes('_') ? operationId.slice(operationId.indexOf('_') + 1) : operationId;
  return core
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .toLowerCase()
    .replace(/^_+|_+$/g, '');
}
