export type ProductRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: unknown;
};

export type ProductResponse = { ok: boolean; status: number; data: unknown };

export class ProductUnreachableError extends Error {}

/** Sends one HTTP request to a product API. Throws ProductUnreachableError on network failures. */
export abstract class ProductHttpClient {
  abstract send(request: ProductRequest): Promise<ProductResponse>;
}
