const SENSITIVE_KEYS = /^(api[-_]?key|authorization|cookie|set-cookie|x-csrf-token|credential|password|token|secret|email|firstname|lastname|name|htmlcontent|subject|content|message)$/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
const BREVO_KEY = /xkeysib-[\w-]+/g;

/** Recursively redacts credentials and personal data before anything is logged. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[depth]';
  if (typeof value === 'string') return value.replace(BREVO_KEY, '[redacted-key]').replace(EMAIL, '[redacted-email]');
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1),
      ]),
    );
  }
  return value;
}

type Level = 'info' | 'warn' | 'error';

/** Structured JSON logger. Every entry is redacted. */
export const log = (level: Level, event: string, fields: Record<string, unknown> = {}) => {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...(redact(fields) as object) });
  if (level === 'error') console.error(line);
  else console.log(line);
};
