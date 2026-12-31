import { afterEach, expect, test, vi } from 'vitest';
import { Object3D } from 'three/webgpu';
import { loadMission } from '../../../tools/sim-runner/load';
import { IssueFilm } from '../../../src/levels/L4/views/issueFilm';
import { emptyInput } from '../../../src/core/InputFrame';
import { missionControls } from '../../../src/sim/missions/controls';
import { l4Anchors } from '../../../src/levels/L4/data';
import { l4Of } from '../../../src/levels/L4/access';
import { storyShot } from '../../../src/sim/missions/story';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

/** She arrives, walks to the edge of the ring and presses E. */
async function handOver(skipAt?: number) {
  const { world, mission } = await loadMission('L4', 1);
  try {
    mission.completeObjective('ride');
    const [x, z] = l4Anchors['l4-quartermaster'],
      { s } = l4Of(mission)!;
    missionControls(world).teleport('player', { x: x + 1.2, z: z + 0.4 });
    world.applyInput({ ...emptyInput(), interact: true }, 'keyboard');
    world.update();
    const asked = world.tick;
    expect(s.issueAt).toBeGreaterThan(0);
    expect(s.gunAt, 'nobody has a gun in her hands before he gave it to her').toBe(0);
    expect(storyShot(world)?.lockInput).toBe(true);
    world.applyInput(emptyInput(), 'keyboard');
    const stages: unknown[] = [],
      host = Object.assign(filmHost(world), { presentCourierStage: (stage: unknown) => stages.push(stage), actions: () => ({ copyOf: () => new Object3D() }) }),
      film = new IssueFilm(host);
    const result = watch(host, film, () => s.gunAt > 0, skipAt),
      she = world.entities.get(1)!.transform;
    film.update();
    const out = {
      ...result,
      seconds: (s.gunAt - asked) / 60,
      alarm: s.warAt - s.gunAt,
      free: !world.storyLock,
      away: Math.hypot(she.x - -24.4, she.z - 0.6),
      held: stages.some(stage => !!(stage as { hold?: unknown })?.hold),
      cleared: stages.at(-1) === undefined,
      gun: film.object.visible,
    };
    film.dispose();
    return out;
  } finally {
    world.dispose();
  }
}

test('the quartermaster hands her the gun over the counter; the alarm goes off when she has it, watched or skipped', async () => {
  const watched = await handOver(),
    skipped = await handOver(60);
  expect(watched.seconds).toBeGreaterThan(2);
  expect(watched.seconds).toBeLessThan(4);
  expect(watched.alarm).toBe(0);
  expect(watched.free).toBe(true);
  expect(watched.away).toBeLessThan(0.2);
  expect(watched.filmed).toBeGreaterThan(150);
  expect(watched.held).toBe(true);
  expect(watched.cleared).toBe(true);
  expect(watched.gun, 'the one on the counter is gone').toBe(false);
  expect(skipped.filmed).toBeLessThan(62);
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);
