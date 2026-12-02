// r39-markers (r38-vqa P2-1/P2-3, P3): objective markers must lead to where the trigger fires. Called from tests/engine/missions.test.ts.
import { expect } from 'vitest';
import * as RAPIER from '@dimforge/rapier3d-compat';
import { emptyInput } from '../../src/core/InputFrame';
import { inRect, l8Route, l8EncounterGates } from '../../src/levels/L8/data/bosses';
import { l9Course } from '../../src/levels/L9/data';
import { markerAnchor } from '../../src/presentation/markerAnchor';
import { decodeSave } from '../../src/sim/progression/Save';
import { loadLevel } from '../../tools/sim-runner/load';
import { readFixture } from '../../tools/qa/fixture-io';
import { l9Of } from '../../src/levels/L9/access';

/** L8 route legs end inside the entry so following the marker reaches the encounter trigger. */
export async function checkL8RouteMarkers(): Promise<void> {
  expect(l8Route.length).toBe(6);
  for (const stage of l8Route) {
    const last = stage.nodes[stage.nodes.length - 1];
    const gate = stage.entry ?? (stage.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
    expect(gate, `${stage.id}: has an entry gate`).toBeDefined();
    expect(inRect(last, stage.zone), `${stage.id}: marker lies inside the encounter`).toBe(true);
    expect(Math.hypot(last.x - gate!.x, last.z - gate!.z), `${stage.id}: marker is close to the entry gate`).toBeLessThan(8);
  }
}

/** L9 bridge: the marker sits on the deck and a held, near-stationary APC on the deck starts the collapse. */
export async function checkL9BridgeMarker(): Promise<void> {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l9-at-bridge.json.br').campaign));
  if (decoded.status !== 'ok') throw new Error('fixture does not decode');
  const world = await loadLevel('L9', 1, decoded.save, 0, { quality: 'low' });
  try {
    const m = world.systems.missions!,
      l9 = l9Of(m)!;
    expect(l9.driving.state.evacuationDone).toBe(true);
    const marker = markerAnchor(m)!;
    expect(marker.x, 'ring on the deck, not at the gate wall').toBeGreaterThanOrEqual(l9Course.bridge.x);
    expect(marker.x).toBeLessThanOrEqual(l9Course.bridge.endX);
    const fixed = { x: marker.x, z: marker.z };
    const player = world.entities.get(1)!;
    const playerStart = { ...player.transform };
    Object.assign(player.transform, { x: player.transform.x + 7, z: player.transform.z + 5 });
    expect(markerAnchor(m)).toMatchObject(fixed);
    Object.assign(player.transform, playerStart);
    const car = world.systems.vehicles!.cars.get(l9.state.carId)!,
      pose = { x: 490, y: car.entity.transform.y, z: 0 };
    car.physics.body.setTranslation(pose, true);
    car.physics.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(car.entity.transform, pose);
    for (let i = 0; i < 30 && l9.state.phase === 'driving'; i++) world.update();
    expect(l9.state.phase, 'standing on the deck is enough').not.toBe('driving');
  } finally {
    world.dispose();
  }
}

/**
 * r38-vqa P2-2 / r42-l9pin (r41-vqa P1-1): an APC pinned between barriers with the gas held gets free within 15 s, also while the
 * driver taps the handbrake as the shake-off hint says, and also when the hull cannot move at all (a held impact stall: the r41
 * APC sat frozen 330 s and never counted a recovery). The new pose never overlaps a wall.
 */
export async function checkL9ApcPocket(): Promise<void> {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l9-at-bridge.json.br').campaign));
  if (decoded.status !== 'ok') throw new Error('fixture does not decode');
  for (const variant of ['gas', 'gas+handbrake', 'frozen'] as const) {
    const world = await loadLevel('L9', 1, decoded.save, 0, { quality: 'low' });
    try {
      const l9 = l9Of(world.systems.missions!)!,
        car = () => world.systems.vehicles!.cars.get(l9.state.carId)!;
      const { x, z } = car().entity.transform;
      for (const [bx, bz, hx, hz, name] of [
        [x + 6, z, 0.5, 7, 'front'],
        [x - 8, z, 0.5, 7, 'rear'],
        [x - 1, z + 2.6, 7, 0.3, 'left'],
        [x - 1, z - 2.6, 7, 0.3, 'right'],
      ] as const) {
        world.physics.world!.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.5, hz).setTranslation(bx, 1.5, bz));
        world.solids.setBarrier(`r39.${name}`, { x: bx, y: 1.5, z: bz, halfX: hx, halfY: 1.5, halfZ: hz } as never);
      }
      let away = 0;
      for (let i = 0; i < 900 && !away; i++) {
        if (variant === 'frozen') car().entity.vehicle!.impactStallUntil = world.tick + 600;
        const frame = emptyInput();
        frame.drive = { throttle: 1, steer: 0 } as never;
        frame.brake = false;
        if (variant === 'gas+handbrake') frame.handbrake = i % 90 < 24;
        world.applyInput(frame, 'keyboard');
        world.update();
        const t = car().entity.transform;
        if (Math.abs(t.z - z) > 4 || t.x > x + 7 || t.x < x - 9) away = i;
      }
      expect(away, `${variant}: the APC left the pocket within 15 s`).toBeGreaterThan(0);
      const t = car().entity.transform,
        def = car().physics.def;
      for (let d = -def.length / 2; d <= def.length / 2; d += 1)
        expect(
          world.systems.infected!.nav.clear(t.x + Math.cos(t.yaw) * d, t.z - Math.sin(t.yaw) * d, def.width / 2),
          `${variant}: hull clear of walls at ${d} m`,
        ).toBe(true);
    } finally {
      world.dispose();
    }
  }
}

/**
 * r43-l9loop: the passive courier at the open hatch died every ~23 s and each reload of `evac-point` restarted the 30 s hold (12 deaths,
 * no finish). The 1st reload still starts over; from the 2nd on the hold keeps its progress, so the loop always ends.
 */
export async function checkL9EvacFailForward(): Promise<void> {
  const decoded = decodeSave(JSON.stringify(readFixture('tests/fixtures/saves/qa/l9-at-bridge.json.br').campaign));
  if (decoded.status !== 'ok') throw new Error('fixture does not decode');
  const world = await loadLevel('L9', 1, decoded.save, 0, { quality: 'low' });
  try {
    const m = world.systems.missions!,
      l9 = l9Of(m)!,
      run = 720;
    l9.driving.state.evacuationDone = false;
    l9.driving.state.evacuationAt = world.tick;
    m.checkpoint('evac-point');
    const waited = () => world.tick - l9.driving.state.evacuationAt!;
    const seen: number[] = [];
    for (let death = 1; death <= 3; death++) {
      for (let i = 0; i < run; i++) {
        const f = emptyInput();
        f.brake = true;
        world.applyInput(f, 'keyboard');
        world.update();
      }
      seen.push(waited());
      m.restore('evac-point');
      seen.push(waited());
    }
    expect(seen[1], 'the 1st reload restarts the hold').toBeLessThan(5);
    expect(seen[3], 'the 2nd reload keeps the hold progress').toBeGreaterThanOrEqual(run - 10);
    expect(seen[5], 'the 3rd reload keeps adding up').toBeGreaterThanOrEqual(run * 2 - 20);
  } finally {
    world.dispose();
  }
}
