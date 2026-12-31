import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

/** The door each of the two hides behind: its plane and the way out. */
const doors = {
  mia: { x: -31.87, z: -46.7, nx: 0, nz: 1 },
  okafor: { x: -35.6, z: -2.7, nx: 1, nz: 0 },
  sam: { x: -43.41, z: 47.67, nx: 0.04, nz: 0.999 },
  dale: { x: -5.15, z: 4.4, nx: -0.06, nz: -0.998 },
};
/** Three cases lie before the bus (views/ruins.ts): nobody walks over them. */
const cases = { x: [-46.5, -44.67], z: [47.93, 48.6] };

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
    const lies = [...w.entities.iterate()].filter(o => o !== e && !o.hidden && o.civilian?.state === 'finished').map(o => ({ ...o.transform }));
    let said = -1,
      free = -1;
    const off = w.events.on('dialogue.line', x => {
      if (x.type === 'dialogue.line' && x.id === `L5.found.${r.key}`) said = w.tick;
    });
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
      if (e.civilian!.walkOut) free = w.tick + 1;
      if (r.key === 'sam') expect(at.x > cases.x[0] - 0.2 && at.x < cases.x[1] + 0.2 && at.z > cases.z[0] - 0.2 && at.z < cases.z[1] + 0.2, 'sam walks through the cases').toBe(false);
      if (r.key === 'dale') for (const o of lies) expect(Math.hypot(o.x - at.x, o.z - at.z), 'dale walks over somebody').toBeGreaterThan(1.1);
    }
    off();
    expect(first, r.key).toBeTruthy();
    expect(leapt, `${r.key} leaps`).toBeLessThan(0.25);
    expect(free, `${r.key} walks`).toBeGreaterThan(0);
    expect(said, `${r.key} speaks once he is out`).toBeGreaterThanOrEqual(free);
    expect(e.civilian!.walkOut, r.key).toBeUndefined();
    expect(e.emerging, r.key).toBeFalsy();
    const door = doors[r.key as keyof typeof doors];
    if (door) {
      const out = (p: { x: number; z: number }) => (p.x - door.x) * door.nx + (p.z - door.z) * door.nz;
      expect(out(first!), `${r.key} is first inside`).toBeLessThan(-0.9);
      expect(out(last!), `${r.key} is outside in the end`).toBeGreaterThan(0.9);
      expect([...w.doors.opened.values()].some(d => Math.hypot(d.x - door.x, d.z - door.z) < 0.2)).toBe(true);
    }
    // The front of the pharmacy has no door that opens: she comes out at its back, 3.3 m behind its middle, and round the corner.
    if (r.key === 'rosa') expect(first!.z, 'rosa is first behind the house').toBeLessThan(34.2);
    // Behind the wreck or at the shop front, not in front of the courier's feet.
    else expect(Math.hypot(first!.x - ring.x, first!.z - ring.z), r.key).toBeGreaterThan(1);
  }
}, 120_000);
