import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

/** The door each of the two hides behind: its plane and the way out. */
const doors = { mia: { x: -31.87, z: -46.7, nx: 0, nz: 1 }, okafor: { x: -35.6, z: -2.7, nx: 1, nz: 0 } };

test('the survivors come out of their hiding places on their own feet', async () => {
  const w = (world = await loadLevel('L5', 1)),
    mission = w.systems.missions!,
    s = mission.state.l5!;
  w.systems.combat!.damage.god = true;
  for (const e of [...w.systems.infected!.active]) w.systems.infected!.release(e);
  s.phase = 'search';
  const player = w.entities.get(1)!;
  for (const r of s.survivors) {
    const ring = mission.def.anchors[`l5-ring-${r.key}`],
      e = w.entities.get(r.id)!;
    let last: { x: number; z: number } | null = null,
      first: { x: number; z: number } | null = null,
      leapt = 0;
    for (let i = 0; i < 60 * 9 && (!last || e.civilian!.walkOut || i < 90); i++) {
      // Two metres beside the ring, as somebody who has come to look.
      if (!first) {
        Object.assign(player.transform, { x: ring.x + 1.6, z: ring.z + 1 });
        w.physics.playerBody!.setTranslation(player.transform, true);
      }
      w.update();
      if (e.hidden) continue;
      const at = { x: e.transform.x, z: e.transform.z };
      first ??= at;
      if (last) leapt = Math.max(leapt, Math.hypot(at.x - last.x, at.z - last.z));
      last = at;
    }
    expect(first, r.key).toBeTruthy();
    expect(leapt, `${r.key} leaps`).toBeLessThan(0.3);
    expect(e.civilian!.walkOut, r.key).toBeUndefined();
    expect(e.emerging, r.key).toBeFalsy();
    const door = doors[r.key as keyof typeof doors];
    if (door) {
      const out = (p: { x: number; z: number }) => (p.x - door.x) * door.nx + (p.z - door.z) * door.nz;
      expect(out(first!), `${r.key} is first inside`).toBeLessThan(-1);
      expect(out(last!), `${r.key} is outside in the end`).toBeGreaterThan(0.9);
      expect([...w.doors.opened.values()].some(d => Math.hypot(d.x - door.x, d.z - door.z) < 0.2)).toBe(true);
    }
    // The front of the pharmacy has no door that opens: she comes out at its back, 3.3 m behind its middle, and round the corner.
    if (r.key === 'rosa') expect(first!.z, 'rosa is first behind the house').toBeLessThan(34.2);
    // Behind the wreck or at the shop front, not in front of the courier's feet.
    else expect(Math.hypot(first!.x - ring.x, first!.z - ring.z), r.key).toBeGreaterThan(1);
  }
}, 120_000);
