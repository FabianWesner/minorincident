import { expect, test } from 'vitest';
import { emptyInput } from '../../../src/core/InputFrame';
import { cure } from '../../../src/levels/L10/district';
import { cureWeaponPickups } from '../../../src/levels/L10/encounters';
import { l10PursuitOf } from '../../../src/levels/L10/services';
import { validCureCheckpoint } from '../../../src/levels/L10/cureSave';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

// PO 2026-12-16 (L10, build 6cfd8e02):
// "I got the Molotov cocktail, then I died, and then the next checkpoint was not the Molotov cocktail anymore" and
// "after I died the first time, the Mega is gone. I am not hunted by the Mega anymore."

const carried = (w: SimWorld) => {
  const p = w.entities.get(1)!;
  return [...(p.weapons?.LEFT.rack ?? []), ...(p.weapons?.RIGHT.rack ?? [])].map(s => s.id);
};
function teleport(w: SimWorld, x: number, z: number): void {
  const p = w.entities.get(1)!;
  Object.assign(p.transform, { x, y: (w.systems.districts?.groundHeight(x, z) ?? 0) + 0.7, z });
  w.physics.playerBody!.setTranslation(p.transform, true);
}
/** Real input frames toward `to` (or standing), the courier kept alive unless `mortal`. */
function run(w: SimWorld, ticks: number, to?: { x: number; z: number }, mortal = false): void {
  for (let i = 0; i < ticks; i++) {
    const frame = emptyInput(),
      p = w.entities.get(1)!;
    if (!mortal && p.survivor!.diedAt === null) p.health.current = p.health.max;
    if (to) {
      const dx = to.x - p.transform.x,
        dz = to.z - p.transform.z,
        d = Math.hypot(dx, dz);
      if (d > 0.3) frame.move = { x: dx / d, z: dz / d };
    }
    w.applyInput(frame, 'keyboard');
    w.update();
  }
}
/** Kill the courier and run until the shared respawn restored the checkpoint. */
function dieAndRetry(w: SimWorld): void {
  w.systems.player!.damage(1e6, w.tick, true);
  for (let i = 0; i < 900 && w.entities.get(1)!.survivor!.diedAt !== null; i++) run(w, 1, undefined, true);
  expect(w.entities.get(1)!.survivor!.diedAt).toBeNull();
}
/** Seconds until the living Mega is within `m` of the courier (Infinity if not within `limitS`). */
function megaArrives(w: SimWorld, m: number, limitS: number): number {
  for (let s = 0; s < limitS * 4; s++) {
    run(w, 15);
    const pursuit = l10PursuitOf(w)!;
    if (pursuit.alive() && pursuit.distance() <= m) return (s + 1) / 4;
  }
  return Infinity;
}

test('L10 retry keeps a route find taken after the checkpoint, and the Mega keeps hunting', async () => {
  const w = await loadLevel('L10', 1);
  try {
    const mission = w.systems.missions!;
    // The courier passes the fringe checkpoint (x 990) and takes the shed molotov 175 m further on.
    for (const x of [700, 900, 1000, 1100]) {
      teleport(w, x, 80);
      run(w, 30);
    }
    const checkpoint = mission.state.checkpoint;
    expect(checkpoint).toBe('cure-fringe-mid');
    const [mx, mz] = cure.anchors['shed-molotov'];
    teleport(w, mx - 3, mz);
    run(w, 240, { x: mx, z: mz });
    expect(carried(w)).toContain('weapon.molotov');
    // The patched retry snapshot is what Continue loads: it must still pass the L10 save validation.
    expect(validCureCheckpoint(mission.saveResume().checkpoint), 'saved retry checkpoint stays valid').toBe(true);

    // 1. Pick up -> die -> restore: the molotov stays in the rack, no second copy lies at the shed.
    dieAndRetry(w);
    expect(mission.state.checkpoint).toBe(checkpoint);
    expect(carried(w), 'the molotov survives the retry').toContain('weapon.molotov');
    const molotovsOnGround = () => [...w.entities.iterate()].filter(e => e.pickup && e.archetype === 'weapon.molotov').length;
    expect(molotovsOnGround()).toBe(0);
    // The shed comes back into residency: the find is not placed again while she carries it.
    teleport(w, mx - 20, mz);
    run(w, 120);
    expect(molotovsOnGround()).toBe(0);
    expect(cureWeaponPickups.some(p => p.action === 'weapon.molotov')).toBe(true);

    // 2. The Mega is introduced after this checkpoint was captured. Once it hunts her, a death must not send it back to its
    // 45 s introduction: it re-enters off screen and reaches her within 20 s.
    teleport(w, 1000, 80);
    run(w, 60);
    expect(megaArrives(w, 15, 90), 'the Mega first catches up').toBeLessThan(90);
    dieAndRetry(w);
    const back = megaArrives(w, 30, 20);
    expect(back, 'Mega back on her within 20 s of a retry to a checkpoint that predates it').toBeLessThanOrEqual(20);

    // 3. A checkpoint captured while the Mega hunts: the retry places it at the off-screen hunting gap, not 500 m back.
    const fringe = cure.regions.find(r => r.checkpoint === 'cure-residential')!;
    const next = cure.regions[cure.regions.indexOf(fringe) + 1];
    const [nx, nz] = next.route[1];
    teleport(w, nx, nz);
    run(w, 60);
    expect(mission.state.checkpoint).toBe(next.checkpoint);
    const before = mission.state.checkpoint;
    // The test skipped the road between: bring the hunter along (as if it had followed her), then let it close in.
    const mega = l10PursuitOf(w)!.entity()!;
    Object.assign(mega.transform, { x: nx - 25, z: nz });
    w.spatial.set(mega.id, mega.transform.x, mega.transform.z);
    expect(megaArrives(w, 15, 60)).toBeLessThan(60);
    dieAndRetry(w);
    expect(mission.state.checkpoint).toBe(before);
    const pursuit = l10PursuitOf(w)!;
    expect(pursuit.alive()).toBe(true);
    expect(pursuit.distance(), 'restored off screen').toBeGreaterThanOrEqual(60);
    expect(megaArrives(w, 30, 20), 'and hunting her again within 20 s').toBeLessThanOrEqual(20);
  } finally {
    w.dispose();
  }
}, 240_000);
