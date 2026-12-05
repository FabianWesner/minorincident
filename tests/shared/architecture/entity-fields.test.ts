import { test } from 'vitest';
import * as support from '../../helpers/architecture/architectureSupport';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { architectureProgram as isolatedProgram } from '../../helpers/architecture/architectureProgram';
const { architectureProgram, duplicateLevelMembers, entityFieldWriters, expect, levelSeams, undeclaredEntityFields } = support;

test('single-level entity component fields are declared', () => {
  const writers = entityFieldWriters(architectureProgram());
  expect(writers.size, 'scanner must discover existing fields').toBeGreaterThan(0);
  expect(undeclaredEntityFields(writers, levelSeams.entityFields)).toEqual([]);
  expect(Object.keys(levelSeams.entityFields).filter(field => !writers.has(field))).toEqual([]);
});

test('augmented member names have one level owner', () => {
  expect(duplicateLevelMembers(architectureProgram())).toEqual([]);
});

test('a second declaration of an augmented member fails', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'duplicate-level-member-'));
  try {
    mkdirSync(resolve(root, 'src/levels/L5'), { recursive: true }); mkdirSync(resolve(root, 'src/levels/L6'), { recursive: true });
    writeFileSync(resolve(root, 'src/types.ts'), 'export interface Result {}');
    for (const level of ['L5', 'L6'])
      writeFileSync(resolve(root, `src/levels/${level}/record.ts`), `import '../../types'; declare module '../../types' { interface Result { survivors?: string[] } }`);
    expect(duplicateLevelMembers(isolatedProgram(root, ['src/types.ts', 'src/levels/L5/record.ts', 'src/levels/L6/record.ts']))).toEqual(['Result.survivors: L5, L6']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
