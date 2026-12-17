import { Injectable } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '#config/env.js';
import { EvidenceStore } from '#modules/integrations/application/ports/evidence-store.port.js';

/** Writes evidence JSON files into the repository's evidence/ folder (EVIDENCE_DIR). */
@Injectable()
export class FsEvidenceStore extends EvidenceStore {
  record(actionId: string, evidence: Record<string, unknown>): string {
    const fileName = `reproduction-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const dir = join(env().EVIDENCE_DIR, actionId);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileName), JSON.stringify(evidence, null, 2));
    return `evidence/${actionId}/${fileName}`;
  }
}
