import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import pino, { type Logger, type TransportTargetOptions } from 'pino';
import { activeTraceIds } from '#shared/infra/telemetry/spans.js';
import { requestContext } from './request-context.js';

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

/**
 * Logging configuration, read straight from the environment so logging works before (and without)
 * the full app config:
 *   LOG_LEVEL   trace | debug | info | warn | error | fatal | silent   (default info; warn under tests)
 *   LOG_FORMAT  pretty | json   (default pretty in development, json when NODE_ENV=production)
 *   LOG_DIR     folder for rotated JSON log files (default logs, relative to back-end/; empty disables)
 */
function loggingConfig() {
  const isTest = Boolean(process.env.VITEST) || process.env.NODE_ENV === 'test';
  const isProduction = process.env.NODE_ENV === 'production';
  return {
    level: process.env.LOG_LEVEL || (isTest ? 'warn' : 'info'),
    format: process.env.LOG_FORMAT || (isProduction ? 'json' : 'pretty'),
    dir: isTest ? '' : (process.env.LOG_DIR ?? 'logs'),
  };
}

function createRootLogger(): Logger {
  const { level, format, dir } = loggingConfig();
  const targets: TransportTargetOptions[] = [];

  targets.push(
    format === 'pretty'
      ? { target: 'pino-pretty', level, options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname', messageKey: 'msg' } }
      : { target: 'pino/file', level, options: { destination: 1 } },
  );

  if (dir) {
    const folder = resolve(process.cwd(), dir);
    mkdirSync(folder, { recursive: true });
    // One JSON file per day, last 7 kept; logs/current.log always points at today's file.
    targets.push({
      target: 'pino-roll',
      level,
      options: { file: resolve(folder, 'api'), extension: '.log', frequency: 'daily', limit: { count: 7 }, mkdir: true, symlink: true },
    });
  }

  return pino({
    level,
    base: { service: 'dictate-api' },
    timestamp: pino.stdTimeFunctions.isoTime,
    // Log ↔ trace correlation: every line written inside a span carries its OpenTelemetry ids.
    mixin: () => {
      const ids = activeTraceIds();
      return ids ? { trace_id: ids.traceId, span_id: ids.spanId } : {};
    },
    // Second safety net on top of redact(): headers that must never reach a log line.
    redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["api-key"]', 'res.headers["set-cookie"]'], censor: '[redacted]' },
    transport: { targets },
  });
}

/** The single pino instance: used by Nest (via nestjs-pino), HTTP request logs and log(). */
export const rootLogger: Logger = createRootLogger();

type Level = 'debug' | 'info' | 'warn' | 'error';

/** Structured domain event. Fields are redacted; the current request id is attached when there is one. */
export const log = (level: Level, event: string, fields: Record<string, unknown> = {}) => {
  const requestId = requestContext.getStore()?.requestId;
  rootLogger[level]({ event, ...(requestId ? { requestId } : {}), ...(redact(fields) as object) }, event);
};
