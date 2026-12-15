/** g-l8-uat: the PO's 2026-12-12 L8 UAT decisions as data and pure rules (no level load). */
import { expect, test } from 'vitest';
import {
  inRect,
  l8AnimalAwareness,
  l8AnimalHp,
  l8BossArenas,
  l8ElephantImpactShare,
  l8MoveSpeed,
  l8PlazaCell,
  l8PlazaSeal,
  l8Route,
  l8EnclosureFootprints,
  zebraLaneZ,
} from '../../src/levels/L8/data/bosses';
import { l8LegWaves } from '../../src/levels/L8/data/legWaves';
import { distanceToRect, plazaMaySeal } from '../../src/levels/L8/zoo/gates';
import { recentlyHit } from '../../src/levels/L8/arenas/awareness';

const def = (id: string) => l8BossArenas.find(a => a.id === id)!;

// Orchestrator decision 2026-12-15 (g-l8-lions): lion x2 and lioness x1.5. Every arena retry now restarts the fight at full
// health (PO 2026-12-15, "both should be fully reactivated"); the PO's 12-12 x4/x3 was set while retries kept the wounds.
test('UAT 3: lion x2 and lioness x1.5 of the authored 1000 HP; other animals keep the arena HP', () => {
  expect(l8AnimalHp(def('lion'), 'infected.lion')).toBe(2 * def('lion').hp);
  expect(l8AnimalHp(def('lion'), 'infected.lioness')).toBe(1.5 * def('lion').hp);
  expect(l8AnimalHp(def('zebra'), 'infected.zebra')).toBe(2000);
  expect(l8AnimalHp(def('gorilla'), 'infected.gorilla')).toBe(1200);
});

test('UAT 8: only the gorilla walks 25 % faster', () => {
  expect(l8MoveSpeed(def('gorilla'))).toBe(1.25);
  for (const a of l8BossArenas) if (a.id !== 'gorilla') expect(l8MoveSpeed(a), a.id).toBe(1);
});

test('UAT 9: the elephant has the most health and a wall impact no longer kills him', () => {
  const elephant = def('elephant');
  for (const a of l8BossArenas) if (a.id !== 'elephant') expect(elephant.hp, a.id).toBeGreaterThan(l8AnimalHp(a, `infected.${a.id}`));
  expect(elephant.hp).toBeGreaterThan(l8AnimalHp(def('lion'), 'infected.lion'));
  // Three impacts take less than half of him: the gun has to finish the fight.
  expect(3 * l8ElephantImpactShare).toBeLessThan(0.5);
  expect(elephant.counter).not.toMatch(/three impacts stop him/i);
});

test('UAT 6: the zebra staging lines lie inside the paddock fences', () => {
  const zone = l8Route.find(r => r.id === 'zebra')!.zone;
  for (const side of [1, -1] as const) {
    const z = zebraLaneZ(side);
    expect(z, `side ${side}`).toBeGreaterThan(zone.z0 + 1);
    expect(z, `side ${side}`).toBeLessThan(zone.z1 - 1);
  }
  expect(zebraLaneZ(1)).toBeLessThan(zebraLaneZ(-1));
});

test('UAT 7: a hit keeps an arena aware for its memory window only', () => {
  expect(recentlyHit(100, undefined)).toBe(false);
  expect(recentlyHit(100, 100)).toBe(true);
  expect(recentlyHit(100 + l8AnimalAwareness.memoryTicks - 1, 100)).toBe(true);
  expect(recentlyHit(100 + l8AnimalAwareness.memoryTicks, 100)).toBe(false);
  // A restored (rebased) timeline never reads a future hit as remembered.
  expect(recentlyHit(50, 100)).toBe(false);
});

test('UAT 4: the pond-to-lion and lion-to-primate legs have walk-in cohorts outside every enclosure and the plaza', () => {
  const legNode = (id: string, n: number) => l8Route.find(r => r.id === id)!.nodes[n]!;
  expect(inRect(legNode('lion', 0), l8LegWaves[0]!.rect), 'pond exit to lion entry').toBe(true);
  expect(inRect(legNode('monkey', 0), l8LegWaves[1]!.rect), 'lion exit to primate entry').toBe(true);
  expect(inRect(legNode('monkey', 1), l8LegWaves[1]!.rect)).toBe(true);
  const bits = l8LegWaves.map(l => l.bit);
  expect(new Set(bits).size).toBe(bits.length);
  for (const bit of bits) expect([1, 2, 4, 8].includes(bit), `bit ${bit} is new`).toBe(false);
  const overlaps = (a: { x0: number; z0: number; x1: number; z1: number }, b: typeof a) =>
    a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;
  for (const leg of l8LegWaves) {
    expect(overlaps(leg.rect, l8PlazaCell), `${leg.bit} vs plaza`).toBe(false);
    for (const stage of l8Route) expect(overlaps(leg.rect, stage.zone), `${leg.bit} vs ${stage.id}`).toBe(false);
    for (const pen of l8EnclosureFootprints.filter(f => f.id === 'monkey' || f.id === 'flamingo'))
      expect(overlaps(leg.rect, pen), `${leg.bit} vs ${pen.id} footprint`).toBe(false);
    expect(leg.count).toBeGreaterThanOrEqual(3);
  }
});

test('UAT 1: the plaza doors wait for members walking up to them, not for a stuck one', () => {
  const s = (seconds: number) => seconds * 60;
  expect(plazaMaySeal([], 0)).toBe(true);
  // The PO's split: members a few metres outside the east door when the old 75 s timeout fired.
  expect(plazaMaySeal([1.5, 3, 4.2], s(l8PlazaSeal.stragglerS + 1))).toBe(false);
  // A straggler far away (stuck) is left behind after the old timeout, as before.
  expect(plazaMaySeal([40], s(l8PlazaSeal.stragglerS))).toBe(true);
  expect(plazaMaySeal([40], s(l8PlazaSeal.stragglerS) - 1)).toBe(false);
  // A member stuck near the cell cannot hold the level forever.
  expect(plazaMaySeal([2], s(l8PlazaSeal.capS))).toBe(true);
  expect(distanceToRect({ x: 0, z: 0 }, l8PlazaCell)).toBe(0);
  expect(distanceToRect({ x: 16, z: 0 }, l8PlazaCell)).toBeCloseTo(3);
  expect(distanceToRect({ x: 16, z: 11 }, l8PlazaCell)).toBeCloseTo(5);
});
