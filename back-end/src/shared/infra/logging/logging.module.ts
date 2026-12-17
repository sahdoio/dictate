import { Module } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { rootLogger } from './logger.js';

type Req = IncomingMessage & { id?: string };

/** Wires pino into Nest: framework logs plus one structured line per HTTP request. */
@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        logger: rootLogger,
        genReqId: (req: Req) => req.id ?? 'unknown',
        customAttributeKeys: { responseTime: 'durationMs' },
        // Health checks would drown everything else.
        autoLogging: { ignore: (req: Req) => req.url?.startsWith('/api/health') ?? false },
        customLogLevel: (_req: Req, res: ServerResponse, err?: Error) =>
          err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        customSuccessMessage: (req: Req, res: ServerResponse) => `${req.method} ${req.url} ${res.statusCode}`,
        customErrorMessage: (req: Req, res: ServerResponse) => `${req.method} ${req.url} ${res.statusCode}`,
        // Only what helps debugging; never headers or bodies (they carry tokens and personal data).
        serializers: {
          req: (req: { id?: string; method: string; url: string }) => ({ requestId: req.id, method: req.method, url: req.url }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      },
    }),
  ],
})
export class LoggingModule {}
