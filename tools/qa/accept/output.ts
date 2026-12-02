/** Owns acceptance output paths and atomic JSON writes, independent of report evaluation. */
import { mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
export const reportRoot = process.env.QA_ACCEPT_ROOT ?? 'docs/reports/acceptance';
export function atomicJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2) + '\n');
  renameSync(`${path}.tmp`, path);
}
