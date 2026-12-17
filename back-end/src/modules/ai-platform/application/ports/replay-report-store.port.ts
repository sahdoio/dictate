import type { ReplayReport } from '#modules/ai-platform/application/replay-catalog.use-case.js';

/** Stores the report of a replay run as evidence and returns its path, relative to the repository. */
export abstract class ReplayReportStore {
  abstract save(report: ReplayReport): string;
}
