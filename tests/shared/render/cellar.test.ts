import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { expect, test } from 'vitest';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { levelFourLayouts } from '../../../src/levels/L4/layout';
import { levelFiveLayouts } from '../../../src/levels/L5/aftermathLayout';
import { Lighting } from '../../../src/render/Lighting';
import { cellarGrade } from '../../../src/render/district/cellarLight';

test('the overnight transition preserves the cellar shell, entrance and solids', () => {
  const base = JSON.parse(readFileSync('public/assets/layouts/D-FAIR.layout.json', 'utf8')) as DistrictLayout;
  function room([layout]: DistrictLayout[]) {
    const shell = layout.placements.find(p => p.assetId === 'int.basement-cellar');
    const solids = layout.colliders.filter(c => c.id.startsWith('dressing:cellar-'));
    expect(shell).toBeDefined();
    expect(solids).toHaveLength(6);
    return { shell, solids, centre: layout.anchors['cellar-interior'], entry: layout.anchors['kessler-cellar-door'] };
  }
  expect(room(levelFiveLayouts([base]))).toEqual(room(levelFourLayouts([base])));
});

test('the cellar key, fill and grade are independent of the exterior preset', () => {
  const light = new Lighting(new Scene());
  function sample(preset: 'clear-afternoon' | 'sunset') {
    light.set(preset);
    cellarGrade(light, 19);
    const { nodes } = light.look;
    return [
      light.direction.value.toArray(),
      light.sun.color.getHex(),
      light.sun.intensity,
      light.field.strength.value,
      light.skyAmbient.value.getHex(),
      light.groundAmbient.value.getHex(),
      light.heroFill.value,
      light.rim.value,
      nodes.gradeAmount.value,
      nodes.gradeSaturation.value,
      nodes.gradeContrast.value,
      nodes.gradeHighlight.value.getHex(),
    ];
  }
  try {
    expect(sample('sunset')).toEqual(sample('clear-afternoon'));
  } finally {
    light.dispose();
  }
});
