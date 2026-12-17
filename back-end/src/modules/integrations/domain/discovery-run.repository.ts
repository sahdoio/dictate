import type { DiscoveryRun } from './discovery-run.entity.js';

export abstract class DiscoveryRunRepository {
  abstract save(run: DiscoveryRun): void;
  abstract findById(userId: string, id: string): DiscoveryRun | undefined;
  abstract findLatest(userId: string): DiscoveryRun | undefined;
}
