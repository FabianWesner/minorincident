/** PO 2026-12-16: "The gorilla shows a red circle before it hits the ground. And I was out of the red circle and it still hit
 * me ... I need to rely on this information." and "the gorilla was beaming from one position to the other a few times".
 * The pound hits exactly the drawn tell (centre and radius placed at the windup, measured from the courier's position), and
 * an arena animal never moves more than ~1 m in one tick during its fight (the unwedge hop is a visible arc). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import { start, strikeMove } from '../../../src/levels/L8/arenas/moves';
import { unwedge } from '../../../src/levels/L8/arenas/tactics';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { loadL8, stageArena, step } from '../../../tools/qa/acceptance/levels/L8/uat-stage';

let w: SimWorld;
let gorilla: EntitySnapshot;
const centre = { x: 0, z: 0 };

function place(e: EntitySnapshot, at: { x: number; z: number }) {
  w.solids.relocate(e, { x: at.x, z: at.z, y: e.transform.y }, 'test.strike-tell', 0, false);
  expect(Math.hypot(e.transform.x - at.x, e.transform.z - at.z), 'placed exactly').toBeLessThan(0.01);
}

/** A pound wound up at `centre` with radius 5; the courier at `offset` metres east of it at impact. Hit or not. */
function pound(offset: number): boolean {
  const zoo = l8Of(w.systems.missions!)!,
    arena = zoo.state.arenas.find(a => a.id === 'gorilla')!,
    p = w.entities.get(1)!;
  delete gorilla.infected!.specialAttack;
  place(gorilla, centre);
  place(p, { x: centre.x + 3, z: centre.z });
  start(zoo.bosses, gorilla, 'gorilla.pound', 42, 0, 5);
  const a = gorilla.infected!.specialAttack!;
  expect({ x: a.area.x, z: a.area.z, r: a.area.radius }, 'the tell is drawn at the windup').toEqual({ ...centre, r: 5 });
  // She steps away during the tell; the blow lands.
  place(p, { x: centre.x + offset, z: centre.z });
  a.stage = 'active';
  strikeMove(zoo.bosses, gorilla, arena, p);
  return a.hitIds.includes(1);
}

describe('L8 arena strike tells', () => {
  beforeAll(async () => {
    w = await loadL8(1);
    stageArena(w, 'gorilla');
    const zoo = l8Of(w.systems.missions!)!;
    gorilla = w.entities.get(zoo.state.arenas.find(a => a.id === 'gorilla')!.ids[0])!;
    w.systems.npcs!.civilians.outbreak!.infect(gorilla, 1);
    step(w, 240, () => !!gorilla.infected && !gorilla.infection);
    expect(gorilla.infected, 'the gorilla has turned').toBeTruthy();
    // An open strip in the gorilla house: the gorilla's spot and 7 m east of it clear for both bodies.
    const open = (x: number, z: number) =>
      [0, 1, 2, 3, 4, 4.8, 5.2, 6, 6.4, 7].every(dx => w.solids.clear({ x: x + dx, y: 0.7, z }, 0.8, gorilla.id, false)) &&
      w.systems.combat!.query.visible({ x, z } as never, { x: x + 7, z } as never);
    search: for (let z = -44; z <= -20; z += 1)
      for (let x = 48; x <= 64; x += 1)
        if (open(x, z)) {
          Object.assign(centre, { x, z });
          break search;
        }
    expect(centre.x, 'found an open strip').toBeGreaterThan(0);
  }, 120_000);
  afterAll(() => w?.dispose());

  it('a courier just outside the drawn pound circle takes no hit', () => {
    expect(pound(5.2)).toBe(false);
    expect(pound(6.4)).toBe(false);
  });
  it('a courier just inside the drawn pound circle is hit', () => {
    expect(pound(4.8)).toBe(true);
  });
  it('the gorilla stays on its tell during the blow (no lunge after the tell)', () => {
    pound(6);
    expect(Math.hypot(gorilla.transform.x - centre.x, gorilla.transform.z - centre.z)).toBeLessThan(0.01);
  });
  it('an unwedge hop travels visibly (at most 0.35 m per tick) instead of beaming', () => {
    delete gorilla.infected!.specialAttack;
    place(gorilla, centre);
    const p = w.entities.get(1)!;
    place(p, { x: centre.x + 10, z: centre.z });
    expect(unwedge(l8Of(w.systems.missions!)!.bosses, gorilla, p.transform)).toBe(true);
    let last = { ...gorilla.transform },
      max = Math.hypot(gorilla.transform.x - centre.x, gorilla.transform.z - centre.z),
      moved = 0;
    step(w, 90, () => {
      const d = Math.hypot(gorilla.transform.x - last.x, gorilla.transform.z - last.z);
      max = Math.max(max, d);
      moved += d;
      last = { ...gorilla.transform };
      return !gorilla.levelActor?.l8Arena?.encounter?.traversal;
    });
    expect(moved, 'it hopped').toBeGreaterThan(1);
    expect(max, 'largest single-tick step').toBeLessThanOrEqual(0.35);
  });
  // PO 2026-12-17: "They need to be vulnerable like any other figure" / "If ... the lions attack a pedestrian or soldier, they
  // will be hurt and also die (and transform into Zombies)".
  it('the pound hurts every person inside its circle, not only the courier', () => {
    const zoo = l8Of(w.systems.missions!)!,
      arena = zoo.state.arenas.find(a => a.id === 'gorilla')!,
      p = w.entities.get(1)!;
    const inside = w.entities.get(zoo.state.guards[0] ?? zoo.state.haleId)!,
      outside = w.entities.get(zoo.state.guards[1] ?? zoo.state.reyesId)!;
    delete gorilla.infected!.specialAttack;
    place(gorilla, centre);
    place(p, { x: centre.x + 6.4, z: centre.z });
    start(zoo.bosses, gorilla, 'gorilla.pound', 42, 0, 5);
    place(inside, { x: centre.x + 3, z: centre.z });
    place(outside, { x: centre.x + 6, z: centre.z });
    const before = [inside.health.current, outside.health.current];
    const a = gorilla.infected!.specialAttack!;
    a.stage = 'active';
    strikeMove(zoo.bosses, gorilla, arena, p);
    expect(a.hitIds.includes(1), 'courier outside').toBe(false);
    expect(inside.health.current, 'the soldier in the circle is hurt').toBeLessThan(before[0]);
    expect(outside.health.current, 'the soldier outside is not').toBe(before[1]);
  });
  it('a person the animal kills turns (the ordinary infected-kill path)', () => {
    const zoo = l8Of(w.systems.missions!)!,
      arena = zoo.state.arenas.find(a => a.id === 'gorilla')!,
      p = w.entities.get(1)!;
    const victim = w.entities.get(zoo.state.guards[2] ?? zoo.state.guards[0])!;
    victim.health.current = 10;
    delete gorilla.infected!.specialAttack;
    place(gorilla, centre);
    place(p, { x: centre.x + 6.4, z: centre.z });
    start(zoo.bosses, gorilla, 'gorilla.pound', 42, 0, 5);
    place(victim, { x: centre.x + 2, z: centre.z });
    gorilla.infected!.specialAttack!.stage = 'active';
    strikeMove(zoo.bosses, gorilla, arena, p);
    expect(!!victim.infection || !!victim.infected, 'the dead soldier is turning').toBe(true);
  });
});
