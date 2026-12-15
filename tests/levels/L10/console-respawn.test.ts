/** P2-B (pre-deploy QA 2026-12-15, verbatim): "L10 final console stand: the real-input playtest dies 14–15 times in a row at
 * 'Install the cure'. Each respawn lands 3–9 m from the console, back in the same pack." Cause (g-l10-console): a death restores
 * the install snapshot without the assault's bodies, so the current wave was owed in full and charged her 3-5 s after the
 * respawn, inside the 15 s mercy window. The finale now honours the respawn's regroup window: no assault admission and no charge
 * progress until it ends; afterwards the stand resumes at full pressure. */
import { expect, test } from 'vitest';
import { decodeSave } from '../../../src/sim/progression/Save';
import { loadLevel } from '../../../tools/sim-runner/load';
import { emptyInput } from '../../../src/core/InputFrame';
import { readFixture } from '../../../tools/qa/fixture-io';
import { l10EncountersOf } from '../../../src/levels/L10/services';
import { respawnHold } from '../../../src/sim/missions/Respawn';
import { cureFinaleText } from '../../../src/levels/L10/LevelTenFinale';
import { followFrustum } from '../../../tools/qa/acceptance/frustum';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

const assaultIds = (world: SimWorld): Set<number> =>
  new Set(
    Object.entries(l10EncountersOf(world)!.state.spawned)
      .filter(([key, id]) => key.startsWith('dispersal-assault:') && (world.entities.get(id)?.health.current ?? 0) > 0)
      .map(([, id]) => id),
  );

test('L10 console stand: a respawn gets its regroup window (no assault admission, charge paused), then the assault resumes', async () => {
  const f = readFixture('tests/fixtures/saves/qa/l10-dispersal-console.json.gz');
  const decoded = decodeSave(JSON.stringify(f.campaign));
  if (decoded.status !== 'ok') throw new Error('decode');
  const world = await loadLevel('L10', 1, decoded.save),
    mission = world.systems.missions!;
  if (decoded.save.levelResume) mission.loadResume(decoded.save.levelResume);
  expect(mission.state.states['cure-installed']).toBe(true);
  expect(mission.state.checkpoint).toBe('cure-disperse-ready');
  const c = mission.def.anchors['cure-console'],
    player = world.entities.get(1)!;
  const tick = (n: number, interact = false) => {
    for (let i = 0; i < n; i++) {
      const frame = emptyInput();
      frame.interact = interact && i % 2 === 0;
      // The browser's follow camera (spawn frustum) every tick, as the headless game and the QA runners set it.
      followFrustum(world, 1);
      world.applyInput(frame, 'keyboard');
      world.update();
    }
  };
  // Stand at the console, activate the charge and let the assault arrive.
  Object.assign(player.transform, { x: c.x + 1.2, z: c.z });
  world.physics.playerBody!.setTranslation({ x: c.x + 1.2, y: player.transform.y, z: c.z }, true);
  for (let i = 0; i < 120 && !mission.state.states['charge-active']; i += 2) tick(2, true);
  expect(mission.state.states['charge-active']).toBe(true);
  world.debug.god = true;
  tick(600);
  expect(assaultIds(world).size).toBeGreaterThan(0);
  world.debug.god = false;

  // Death and the respawn at the console checkpoint.
  world.systems.player!.damage(1e6, world.tick, true);
  for (let i = 0; i < 1200 && player.survivor!.diedAt !== null; i++) tick(1);
  expect(player.survivor!.diedAt).toBeNull();
  const hold = respawnHold(world)!;
  expect(hold).not.toBeNull();
  const charge = mission.state.counters['charge-ticks'],
    before = assaultIds(world);
  // The whole window: nobody new from the assault, no charge progress, nothing reaches her.
  while (world.tick < hold.until - 1) {
    tick(1);
    for (const id of assaultIds(world)) expect(before.has(id)).toBe(true);
    expect(mission.state.counters['charge-ticks']).toBe(charge);
  }
  expect(player.health.current).toBe(player.health.max);
  expect(cureFinaleText(mission)).toMatch(/^Get ready · Charge paused · \d+\/60 s$/);
  // After it the stand is live again: the charge counts and the assault admits.
  world.debug.god = true;
  tick(600);
  expect(mission.state.counters['charge-ticks']).toBeGreaterThan(charge);
  expect([...assaultIds(world)].some(id => !before.has(id))).toBe(true);
  world.dispose();
}, 120_000);
