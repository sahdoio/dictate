import { ProductHttpClient, type ProductRequest, type ProductResponse } from '#modules/integrations/application/ports/product-http-client.port';
import type { ProductRoute, RecordedRequest } from './eval-case.js';

/**
 * The product API, faked: answers from routes and records every request the agents make, so a
 * case can check what would have reached the real product without touching an account.
 */
export class ProductDouble extends ProductHttpClient {
  private log: RecordedRequest[] = [];

  constructor(private readonly routes: ProductRoute[]) {
    super();
  }

  send(request: ProductRequest): Promise<ProductResponse> {
    const url = new URL(request.url);
    const route = this.routes.find(
      (r) => r.method === request.method && (typeof r.path === 'string' ? r.path === url.pathname : r.path.test(url.pathname)),
    );
    const response = route ? route.respond(request) : { ok: false, status: 404, data: { message: `No such resource: ${request.method} ${url.pathname}` } };
    this.log.push({
      method: request.method,
      host: url.host,
      path: url.pathname,
      body: parseBody(request.body),
      status: response.status,
      response: response.data,
    });
    return Promise.resolve(response);
  }

  /** The requests since the last call, oldest first. */
  take(): RecordedRequest[] {
    const taken = this.log;
    this.log = [];
    return taken;
  }
}

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return { raw: body };
    }
  }
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export const ok = (data: unknown, status = 200): ProductResponse => ({ ok: true, status, data });
export const fail = (status: number, message: string): ProductResponse => ({ ok: false, status, data: { code: 'error', message } });
