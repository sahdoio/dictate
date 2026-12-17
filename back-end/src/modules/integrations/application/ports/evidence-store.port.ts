/** Persists verification evidence for private actions. Returns the evidence reference (path). */
export abstract class EvidenceStore {
  abstract record(actionId: string, evidence: Record<string, unknown>): string;
}
