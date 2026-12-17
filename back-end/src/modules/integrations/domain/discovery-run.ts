export type DiscoveryStepStatus = 'pending' | 'running' | 'done' | 'failed';
export type DiscoveryStep = { key: string; label: string; status: DiscoveryStepStatus; detail?: string };

export type DiscoveryRun = {
  id: string;
  userId: string;
  integrationId: string;
  status: 'running' | 'succeeded' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  steps: DiscoveryStep[];
  summary: { total: number; public: number; private: number; enabled: number } | null;
  error: string | null;
};

export abstract class DiscoveryRunRepository {
  abstract save(run: DiscoveryRun): void;
  abstract findById(userId: string, id: string): DiscoveryRun | undefined;
  abstract findLatest(userId: string): DiscoveryRun | undefined;
}
