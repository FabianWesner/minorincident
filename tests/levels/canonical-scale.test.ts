import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import '../../src/levels/install';
import { compositions } from '../../src/content/compositions';
import type { DistrictLayout } from '../../src/content/districts/types';
import { canonicalScales } from '../../src/content/districts/canonicalScale';
import { districtDecor } from '../../src/sim/district/decor';
import { preparePresetLayouts } from '../../src/sim/level/prepareLevelLayouts';
import { levelIds } from '../../src/sim/level/level';

// PO 2026-12-17: "I want to make sure that the dimensions stay the same ... Figures have somehow equally sized these things."
// Every placement of a listed object type, in every level (baked layout, level dressing, render decor), has its one canonical size
// (src/content/districts/canonicalScale.json, docs/process/canonical-scale.md).
test('every level shows each listed object type at its one canonical size', () => {
  const off: string[] = [];
  for (const level of levelIds) {
    const base = compositions[level].districts.map(
      d => JSON.parse(readFileSync(`public/assets/layouts/${d.id}.layout.json`, 'utf8')) as DistrictLayout,
    );
    const layouts = preparePresetLayouts(level, base);
    for (const layout of layouts)
      for (const p of [...layout.placements, ...districtDecor(layout.district, layout.placements)]) {
        const k = canonicalScales[p.assetId];
        if (k !== undefined && p.scale.some(v => Math.abs(v - k) > 1e-6))
          off.push(`${level} ${layout.district} ${p.id} ${p.scale.map(v => +v.toFixed(3)).join('x')} (canonical ${k})`);
      }
  }
  expect(off).toEqual([]);
});
