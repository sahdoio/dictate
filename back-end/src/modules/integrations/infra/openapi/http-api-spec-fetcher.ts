import { Injectable } from '@nestjs/common';
import { ApiSpecFetcher } from '#modules/integrations/application/ports/api-spec-fetcher.port.js';

@Injectable()
export class HttpApiSpecFetcher extends ApiSpecFetcher {
  async fetch(url: string): Promise<Record<string, unknown>> {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`Fetching ${url} returned ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
}
