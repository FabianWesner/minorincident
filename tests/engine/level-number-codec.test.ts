import { expect, test } from 'vitest';
import { levelIds } from '../../src/sim/level/level';
import { newCampaign, startCampaign, beginRewards, revealCards, pickUpgrades } from '../../src/sim/progression/Campaign';
import { decodeSave, encodeSave } from '../../src/sim/progression/Save';

const storedBoundaries = {
  L1: [0, 1],
  L2: [1, 2],
  L3: [2, 3],
  L4: [3, 4],
  L5: [4, 5],
  L6: [5, 6],
  L7: [6, 7],
  L8: [7, 8],
  L9: [8, 9],
  L10: [9, 10],
};

test('version 3 keeps stable numeric fields and round-trips every runtime level and infection record', () => {
  for (const id of levelIds) {
    const [completed, unlocked] = storedBoundaries[id];
    const save = startCampaign(id);
    save.world = { ...save.world, infectionCleared: { level: id, releasedAt: 12, epilogueSeen: true } };
    const disk = JSON.parse(encodeSave(save));
    expect(disk.version).toBe(3);
    expect(disk.unlockedLevel).toBe(unlocked);
    expect(disk.completedLevels).toBe(completed);
    expect(disk).not.toHaveProperty('completedThrough');
    expect(disk.world.infectionCleared.level).toBe(unlocked);
    expect(decodeSave(JSON.stringify(disk))).toEqual({ status: 'ok', save });
  }
});

test('nothing completed persists as zero and returns as null', () => {
  const save = newCampaign();
  const disk = JSON.parse(encodeSave(save));
  expect(disk.completedLevels).toBe(0);
  expect(decodeSave(JSON.stringify(disk))).toEqual({ status: 'ok', save });
});

test('all pending reward phases retain their level id across version-3 storage', () => {
  const save = newCampaign();
  beginRewards(save, 'L1');
  for (const phase of ['unlock', 'cards', 'racks'] as const) {
    if (phase === 'cards') revealCards(save);
    if (phase === 'racks') pickUpgrades(save, save.pending!.cards.slice(0, 2));
    expect(save.pending!.phase).toBe(phase);
    const disk = JSON.parse(encodeSave(save));
    expect(disk.pending.level).toBe(1);
    expect(decodeSave(JSON.stringify(disk))).toEqual({ status: 'ok', save });
  }
});

test('invalid persisted numbers are rejected at the save boundary', () => {
  const disk = JSON.parse(encodeSave(newCampaign()));
  for (const value of [-1, 0, 11, 1.5, 'unknown', null]) {
    expect(decodeSave(JSON.stringify({ ...disk, unlockedLevel: value })).status).toBe('error');
  }
});
