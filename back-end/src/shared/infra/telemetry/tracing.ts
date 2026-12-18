import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { NestInstrumentation } from '@opentelemetry/instrumentation-nestjs-core';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

/** Route-like name for an incoming request: ids are replaced so span names stay low-cardinality. */
function routeName(method: string | undefined, url: string | undefined) {
  const path = (url ?? '/').split('?')[0]
    .replace(/\/(conv|run|turn)_[\w]+/g, '/:id')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/:id')
    .replace(/\/\d+(?=\/|$)/g, '/:id');
  return `${method ?? 'GET'} ${path}`;
}

/**
 * OpenTelemetry bootstrap. Imported by main.ts before Nest so HTTP, Express, pg and fetch are
 * instrumented. Traces go over OTLP to the OpenTelemetry Collector (docker compose), which forwards
 * them to Jaeger. Standard OTel variables apply:
 *   OTEL_SDK_DISABLED              true turns tracing off (always off under tests)
 *   OTEL_SERVICE_NAME              default dictate-api
 *   OTEL_EXPORTER_OTLP_ENDPOINT    default http://localhost:$OTEL_COLLECTOR_PORT (4319), the collector
 */
const disabled = process.env.OTEL_SDK_DISABLED === 'true' || Boolean(process.env.VITEST);

if (!disabled) {
  const collector = `http://localhost:${process.env.OTEL_COLLECTOR_PORT || 4319}`;
  const endpoint = (process.env.OTEL_EXPORTER_OTLP_ENDPOINT || collector).replace(/\/$/, '');

  const sdk = new NodeSDK({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: process.env.OTEL_SERVICE_NAME || 'dictate-api' }),
    traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
    instrumentations: [
      new HttpInstrumentation({
        // Health checks and CORS preflights are noise.
        ignoreIncomingRequestHook: (req) => req.method === 'OPTIONS' || (req.url ?? '').startsWith('/api/health'),
        requestHook: (span, req) => {
          if ('url' in req && !('path' in req)) span.updateName(routeName(req.method, req.url));
        },
        // Outgoing calls are traced by the undici (fetch) instrumentation; avoid the exporter tracing itself.
        ignoreOutgoingRequestHook: () => true,
      }),
      new ExpressInstrumentation(),
      new NestInstrumentation(),
      new PgInstrumentation({ enhancedDatabaseReporting: false }),
      new UndiciInstrumentation({
        // Never record the collector's own export calls.
        ignoreRequestHook: (req) => req.origin.startsWith(endpoint),
        // "POST api.brevo.com" instead of a bare "POST".
        requestHook: (span, req) => span.updateName(`${req.method} ${new URL(req.origin).host}`),
      }),
    ],
  });

  sdk.start();
  const shutdown = () => void sdk.shutdown().finally(() => process.exit(0));
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
