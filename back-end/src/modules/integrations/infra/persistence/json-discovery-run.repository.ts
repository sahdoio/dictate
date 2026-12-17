import { Injectable } from '@nestjs/common';
import { JsonStore } from '#shared/infra/persistence/json-store.js';
import { DiscoveryRunRepository } from '#modules/integrations/domain/discovery-run.repository.js';
import { type DiscoveryRun } from '#modules/integrations/domain/discovery-run.entity.js';

const KEEP_LAST = 20;

@Injectable()
export class JsonDiscoveryRunRepository extends DiscoveryRunRepository {
  private readonly store = new JsonStore<DiscoveryRun[]>('discovery-runs.json');

  save(run: DiscoveryRun): void {
    const others = (this.store.read() ?? []).filter((r) => r.id !== run.id);
    this.store.write([...others, run].slice(-KEEP_LAST));
  }

  findById(userId: string, id: string): DiscoveryRun | undefined {
    return (this.store.read() ?? []).find((r) => r.id === id && r.userId === userId);
  }

  findLatest(userId: string): DiscoveryRun | undefined {
    return (this.store.read() ?? []).filter((r) => r.userId === userId).at(-1);
  }
}
