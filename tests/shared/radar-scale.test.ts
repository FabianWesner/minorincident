import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { radarPlacement, radarRangeM } from '../../src/ui/radarScale';

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });

// PO 2026-12-16 (L10 radar screenshot): "Make sure the distance on the radar is the same on all levels."
test('the radar has one scale for every level, zoom and layer', () => {
  expect(radarRangeM).toBe(30);
  expect(radarPlacement(30, 0)).toEqual({ left: 94, top: 50, clamped: false });
  expect(radarPlacement(0, -15)).toEqual({ left: 50, top: 28, clamped: false });
  expect(radarPlacement(60, 0, true)).toEqual({ left: 94, top: 50, clamped: true });
  expect(radarPlacement(60, 0).left, 'unclamped layers keep the same metres per percent').toBe(138);
  // No level, view or HUD layer keeps a private projection: the old copies were `/ 30) * 44`, `44 / 30` and `44 / Math.max(30`.
  const offenders = [...sources('src/ui'), ...sources('src/levels'), ...sources('src/presentation')].filter(
    file =>
      !file.endsWith('radarScale.ts') &&
      /\/ 30\) \* 44|44 \/ 30|44 \/ Math\.max\(30|radarRangeM\s*=|radarEdgePct\s*=/.test(readFileSync(file, 'utf8')),
  );
  expect(offenders).toEqual([]);
});
