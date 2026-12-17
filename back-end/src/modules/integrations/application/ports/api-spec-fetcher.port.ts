/** Downloads an API description document (OpenAPI JSON). */
export abstract class ApiSpecFetcher {
  abstract fetch(url: string): Promise<Record<string, unknown>>;
}
