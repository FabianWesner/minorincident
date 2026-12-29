import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { DistrictLayout } from '../../../src/content/districts/types';
import { levelTwoLayouts } from '../../../src/levels/L2/layout';
import { marketFronts } from '../../../src/levels/L2/views/shopDisplays';

test('market windows and rescue effects share both placed door centres', () => {
  const town = JSON.parse(readFileSync('public/assets/layouts/D-GROVE.layout.json', 'utf8')) as DistrictLayout;
  const [layout] = levelTwoLayouts([town]);
  for (const { east, x, z } of marketFronts) {
    const door = layout.placements.find(p => p.id === (east ? 'l2-market-door-front' : 'l2-market-door-loading'));
    expect(door?.position).toEqual([x, 0, z]);
  }
});
