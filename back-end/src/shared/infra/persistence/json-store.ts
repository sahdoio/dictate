import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { env } from '../../../config/env.js';

/** Minimal JSON-file persistence. Good enough for a single-user MVP. */
export class JsonStore<T> {
  private readonly path: string;

  constructor(fileName: string) {
    this.path = join(env().DATA_DIR, fileName);
    mkdirSync(dirname(this.path), { recursive: true });
  }

  read(): T | undefined {
    if (!existsSync(this.path)) return undefined;
    return JSON.parse(readFileSync(this.path, 'utf8')) as T;
  }

  write(value: T): void {
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(value, null, 2));
    renameSync(tmp, this.path);
  }
}
