import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { loadMission } from '../../tools/sim-runner/load';
import { emptyInput } from '../../src/core/InputFrame';
import { missionControls } from '../../src/sim/missions/controls';
import { clearEye, eyeRadius } from '../../src/levels/L6/views/eyeClearance';

// Re-review 12-17 (P2): the L6 first-person eye walked into flat untextured walls (gate-90, exit-platform) and spawned inside the
// gate-150 bulkhead at mid-tunnel; survivors walked into the lens (faces ~0.3 m).
const eyeOf = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y - 0.72 + 1.17, p.z);

test('the first-person eye keeps its collision radius clear at every checkpoint and while walking into the walls', async () => {
  const problems: string[] = [];
  const ids = (await loadMission('L6' as never, 1)).mission.def.checkpoints;
  for (const id of ids) {
    const { world, mission } = await loadMission('L6' as never, 1);
    mission.loadCheckpoint(id);
    const p = world.entities.get(1)!.transform;
    if (!world.solids.clear({ x: p.x, y: eyeOf(p).y - 0.45, z: p.z }, eyeRadius, 1, false))
      problems.push(`${id}: spawn eye (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) inside a solid`);
    if (!['gate-90', 'mid-tunnel', 'exit-platform'].includes(id)) continue;
    // Walk into the side walls, the gate and back for 3.5 s each; the lens must always find a clear spot.
    for (const move of [
      { x: 1, z: 0 },
      { x: 0, z: 1 },
      { x: 0, z: -1 },
      { x: -1, z: 0 },
      { x: 1, z: 1 },
    ]) {
      for (let t = 0; t < 210; t++) {
        world.applyInput({ ...emptyInput(), move } as never, 'keyboard');
        world.update();
        if (t % 15) continue;
        const eye = eyeOf(world.entities.get(1)!.transform);
        if (!clearEye(world, eye))
          problems.push(`${id} move ${move.x},${move.z} t${t}: no clear eye near (${eye.x.toFixed(2)}, ${eye.z.toFixed(2)})`);
      }
    }
  }
  expect(problems).toEqual([]);
}, 240_000);

test('a survivor pressed against the courier steps back to the first-person personal space', async () => {
  const { world, mission } = await loadMission('L6' as never, 1);
  mission.loadCheckpoint('gate-90');
  const p = world.entities.get(1)!.transform;
  const row = mission.state.l6!.survivors.find(r => r.status === 'following')!;
  const e = world.entities.get(row.id)!;
  missionControls(world).teleport(row.id, { x: p.x + 0.45, z: p.z - 0.6 });
  expect(Math.hypot(e.transform.x - p.x, e.transform.z - p.z)).toBeLessThan(0.9);
  for (let t = 0; t < 30; t++) world.update();
  // 1.2 m centre to centre: the face stays >= 1 m from the eye (was 0.87 m after the same half second).
  expect(Math.hypot(e.transform.x - p.x, e.transform.z - p.z)).toBeGreaterThan(1.15);
}, 120_000);

// Re-review 12-17 (final): a survivor's head ~0.4 m from the eye at the `abandon` start and retreat heads in the lower corners. Any
// person but a seated or carried one keeps 1.2 m from the courier (hard minimum), staged groups stand behind her, never in front.
test('nobody but a seated or carried person comes within 1.2 m of the first-person eye', async () => {
  const problems: string[] = [];
  for (const cp of ['abandon', 'retreat-pressure', 'gate-90', 'mid-tunnel', 'exit-platform']) {
    const { world, mission } = await loadMission('L6' as never, 1);
    mission.loadCheckpoint(cp);
    const start = world.entities.get(1)!.transform;
    if (cp !== 'abandon')
      for (const r of mission.state.l6!.survivors) {
        const e = world.entities.get(r.id);
        if (r.status === 'following' && e && e.transform.x > start.x) problems.push(`${cp}: survivor ${r.id} staged in front of the eye`);
      }
    let min = Infinity,
      where = '';
    for (let t = 0; t < 60 * 15; t++) {
      if (t) {
        const move = t < 300 ? { x: 0, z: 0 } : t < 600 ? { x: 1, z: 0 } : { x: -1, z: 0 };
        world.applyInput({ ...emptyInput(), move } as never, 'keyboard');
        world.update();
      }
      const p = world.entities.get(1)!.transform;
      for (const e of world.entities.values()) {
        const c = e.civilian;
        if (!c || e.companion || e.hidden || e.health.current <= 0 || e.passengerOf !== undefined) continue;
        if (c.schedule?.[c.scheduleStep ?? 0]?.seat && c.state === 'calm') continue;
        const d = Math.hypot(e.transform.x - p.x, e.transform.z - p.z);
        if (d < min) [min, where] = [d, `t${t} id ${e.id}`];
      }
    }
    if (min < 1.15) problems.push(`${cp}: ${where} at ${min.toFixed(2)} m from the eye`);
  }
  expect(problems).toEqual([]);
}, 240_000);
