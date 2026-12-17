/**
 * Redaction applied to every audit payload before it is stored: credentials are removed,
 * contact data is masked and large values are cut, so the trail stays safe to read and query.
 */
const SECRET_KEY = /(api[-_]?key|password|passwd|secret|token|cookie|authorization|credential)/i;
const SECRET_VALUE = /\b(xkeysib-[\w-]+|xsmtpsib-[\w-]+|sk-[\w-]{10,}|Bearer\s+[\w.~+/-]+=*)/g;
const EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
const MAX_STRING = 500;
const MAX_ITEMS = 20;
const MAX_DEPTH = 6;
const MAX_PAYLOAD_BYTES = 16_384;

export function redactString(value: string): string {
  const masked = value.replace(SECRET_VALUE, '[REDACTED]').replace(EMAIL, '$1***@$2');
  return masked.length > MAX_STRING ? `${masked.slice(0, MAX_STRING)}…[+${masked.length - MAX_STRING} chars]` : masked;
}

function redactValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[TRUNCATED]';
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ITEMS).map((item) => redactValue(item, depth + 1));
    return value.length > MAX_ITEMS ? [...items, `[+${value.length - MAX_ITEMS} items]`] : items;
  }
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      SECRET_KEY.test(key) ? '[REDACTED]' : redactValue(item, depth + 1),
    ]),
  );
}

export function redact(payload: Record<string, unknown>): Record<string, unknown> {
  const result = redactValue(payload, 0) as Record<string, unknown>;
  const bytes = Buffer.byteLength(JSON.stringify(result));
  return bytes > MAX_PAYLOAD_BYTES ? { truncated: true, bytes, keys: Object.keys(result) } : result;
}
