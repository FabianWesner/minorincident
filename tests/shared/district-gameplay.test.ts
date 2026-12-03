import { describe, expect, test } from 'vitest';
import { districtGameplay } from '../../src/content/districts';
import { gameplayForDistrict } from '../../src/sim/level/districtGameplay';
import { levelPackages } from '../../src/sim/level/levelRegistry';
import { loadMission } from '../../tools/sim-runner/load';

describe('district gameplay ownership', () => {
  test('resolves level-authored records independently of the active level', () => {
    const authored = levelPackages().flatMap(level => (level.districtGameplay ? [level.districtGameplay] : []));
    expect(authored).toHaveLength(4);
    for (const gameplay of authored) {
      expect(districtGameplay[gameplay.id]).toBeUndefined();
      expect(gameplayForDistrict(gameplay.id, gameplay)).toBe(gameplay);
    }
  });

  test('keeps shared district records available', () => {
    for (const gameplay of Object.values(districtGameplay)) {
      if (gameplay) expect(gameplayForDistrict(gameplay.id)).toBe(gameplay);
    }
  });
  test('applies the active level’s spawn override when resolving its district', async () => {
    const { world } = await loadMission('L7', 1);
    try {
      expect(world.systems.districts!.districts[0].gameplay.spawns).toEqual([{ anchor: 'l7-night-exit' }]);
    } finally {
      world.dispose();
    }
  }, 30_000);
  test('applies the active level’s photo targets when resolving its district', async () => {
    const { world } = await loadMission('L2', 1);
    try {
      const spot = world.systems.districts!.districts[0].gameplay.photoSpots.find(entry => entry.name === 'l2-cluster');
      expect(spot).toEqual({ name: 'l2-cluster', target: { anchor: 'photo-l2-cluster' }, offset: [22, 26, 22] });
    } finally {
      world.dispose();
    }
  }, 30_000);
});
