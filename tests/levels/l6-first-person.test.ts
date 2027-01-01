import { expect, test } from 'vitest';
import { Vector3 } from 'three';
import { loadMission } from '../../tools/sim-runner/load';
import { emptyInput } from '../../src/core/InputFrame';
import { missionControls } from '../../src/sim/missions/controls';
import { clearEye, eyeHeight, eyeRadius } from '../../src/render/game/eyeClearance';

// Re-review 12-17 (P2): the L6 first-person eye walked into flat untextured walls (gate-90, exit-platform) and spawned inside the
// gate-150 bulkhead at mid-tunnel; survivors walked into the lens (faces ~0.3 m).
const eyeOf = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y - 0.72 + eyeHeight, p.z);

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

// PO 12-17 "I am still much higher than the other people here. Feels like I'm twice as high. This is totally wrong." The lens eye was
// 1.64 m over her floor in the tunnel (1.96 m on the stairs); it is her real eye socket now, so an adult's eyes are level with hers.
test('the first-person eye is the courier eye height over her floor and level with the adults around her', async () => {
  (globalThis as { document?: unknown }).document ??= { createElement: () => ({ isConnected: true, style: {}, dataset: {}, setAttribute() {}, remove() {} }) };
  const { HeroCamera } = await import('../../src/render/game/HeroCamera');
  const { View } = await import('../../src/render/View');
  const { heroineStandingHeight } = await import('../../src/render/npc/figureHeight');
  expect(eyeHeight).toBeGreaterThan(1.38);
  expect(eyeHeight).toBeLessThan(1.42);
  // Since 2027-01-01 the lens is the shared one of every level, which sits 7 cm under that socket.
  const lensHeight = eyeHeight - 0.07;
  const problems: string[] = [];
  for (const cp of ['gate-90', 'mid-tunnel', 'exit-platform']) {
    const { world, mission } = await loadMission('L6' as never, 1);
    mission.loadCheckpoint(cp);
    const view = new View();
    view.reset(world.entities.get(1)!.transform);
    view.streetPreview = true;
    view.setStreet(2.3);
    view.perspective = { mode: 'eyes', choose() {} };
    const lens = new HeroCamera(world, view);
    const districts = world.systems.districts!;
    const look = () => {
      const player = world.entities.get(1)!;
      for (let i = 0; i < 90; i++) lens.advance(player, player.transform, 1 / 60);
      return view.playLens!.position.y;
    };
    const eye = () => {
      const { x, y, z } = world.entities.get(1)!.transform;
      return look() - districts.supportBelow(x, z, y);
    };
    for (let t = 0; t < 5; t++) world.update();
    const onFloor = eye();
    if (Math.abs(onFloor - lensHeight) > 0.01) problems.push(`${cp}: eye ${onFloor.toFixed(2)} m over her floor`);
    // Step down into the track bed right behind the column: her eye is level with an adult survivor's (same floor).
    const row = mission.state.l6!.survivors.find(r => r.status === 'following' && !world.entities.get(r.id)!.civilian?.pet)!;
    const s = world.entities.get(row.id)!.transform;
    missionControls(world).teleport('player', { x: s.x - 1.4, z: s.z });
    for (let t = 0; t < 3; t++) world.update();
    const p = world.entities.get(1)!.transform;
    const hers = look();
    const adultEye = districts.supportBelow(s.x, s.z, s.y) + 0.93 * heroineStandingHeight;
    if (Math.abs(hers - adultEye) > 0.1)
      problems.push(`${cp}: eye ${hers.toFixed(2)} vs adult eye ${adultEye.toFixed(2)} (courier at ${p.x.toFixed(1)},${p.z.toFixed(1)})`);
    // On the escalator stairs the eye follows the steps, nothing extra (the capsule rides ~7 cm over the 29 degree step line,
    // and the drawn body with it).
    if (cp === 'exit-platform') {
      for (const x of [251.5, 254.5]) {
        missionControls(world).teleport('player', { x, z: 15 });
        for (let t = 0; t < 3; t++) world.update();
        const stair = eye();
        if (Math.abs(stair - lensHeight) > 0.1) problems.push(`stairs x${x}: eye ${stair.toFixed(2)} m over the step`);
      }
    }
  }
  expect(problems).toEqual([]);
}, 180_000);

test('retreat shortcuts restore the column leader with the walkers and move toward the exit', async () => {
  for (const id of ['retreat-pressure', 'gate-90', 'mid-tunnel', 'gate-150', 'gate-210', 'exit-platform']) {
    const { world, mission } = await loadMission('L6' as never, 1);
    mission.loadCheckpoint(id);
    const s = mission.state.l6!;
    const courier = world.entities.get(1)!.transform;
    expect(Math.hypot(s.leaderX - courier.x, s.leaderZ - courier.z), id).toBeLessThan(3);
    const front = () => Math.max(...s.survivors.filter(r => r.status === 'following').map(r => world.entities.get(r.id)!.transform.x));
    expect(Math.abs(front() - s.leaderX), id).toBeLessThan(2);
    if (id === 'exit-platform') {
      const start = front();
      for (let i = 0; i < 150; i++) world.update();
      expect(front()).toBeGreaterThan(start);
      mission.restore(id);
      expect(mission.state.l6!.leaderX).toBe(courier.x);
    }
  }
}, 120_000);
