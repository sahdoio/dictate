import { Injectable } from '@nestjs/common';
import {
  ProductHttpClient,
  ProductUnreachableError,
  type ProductRequest,
  type ProductResponse,
} from '#modules/integrations/application/ports/product-http-client.port.js';

const TIMEOUT_MS = 20_000;

@Injectable()
export class FetchProductHttpClient extends ProductHttpClient {
  async send({ method, url, headers, body }: ProductRequest): Promise<ProductResponse> {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new ProductUnreachableError((err as Error).message);
    }
    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* keep the raw text */
    }
    return { ok: res.ok, status: res.status, data };
  }
}
