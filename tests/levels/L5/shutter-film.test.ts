import { l5Of } from '../../../src/levels/L5/access';
import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { l5 } from '../../../src/levels/L5/data';
import { ShutterFilm } from '../../../src/levels/L5/views/shutterFilm';
import { filmHost, watch } from '../../helpers/filmWatch';
import type { SimWorld } from '../../../src/sim/root/SimWorld';

afterEach(() => vi.unstubAllGlobals());

/** From the search to where everybody stands on the stairs and the shutter begins to move. */
async function atTheShutter() {
  const { world, mission } = await loadMission('L5', 1),
    s = mission.state.l5!,
    player = world.entities.get(1)!,
    until = (over: () => boolean) => {
      for (let i = 0; !over(); i++) {
        if (i > 60 * 40) throw new Error('It does not come to that');
        for (const e of [...world.systems.infected!.active]) world.systems.infected!.release(e);
        world.update();
      }
    };
  mission.completeObjective('emerge');
  until(() => s.phase === 'search');
  mission.completeObjective();
  until(() => s.phase === 'metro');
  until(() => s.survivors.every(r => !world.entities.get(r.id)?.civilian?.walkOut));
  const door = mission.def.anchors['l5-metro-shutter'],
    put = (id: number, x: number, z: number) => {
      const e = world.entities.get(id)!;
      Object.assign(e.transform, { x, z });
      world.spatial.set(id, x, z);
    };
  s.survivors.forEach((r, i) => r.status === 'following' && put(r.id, door.x - 1 + 0.6 * (i % 4), door.z + 4 + Math.floor(i / 4)));
  for (const e of world.entities.iterate()) if (e.companion) put(e.id, door.x + 0.6, door.z - 1.3);
  put(1, door.x + 0.5, door.z - 2.4);
  world.physics.playerBody!.setTranslation(player.transform, true);
  until(() => s.shutterAt > 0);
  // The picture shows her standing: no key moves her.
  expect(world.storyLock).toBeTruthy();
  return { world, mission, s };
}
const stationed = (world: SimWorld, ids: readonly number[]) => ids.map(id => world.entities.get(id)!);

async function ending(skipAt?: number) {
  const { world, mission, s } = await atTheShutter();
  try {
    const stages: unknown[] = [],
      host = Object.assign(filmHost(world), { presentCourierStage: (stage: unknown) => stages.push(stage) }),
      film = new ShutterFilm(host);
    // Nobody of those who wait below stands in the open.
    expect(stationed(world, s.stationIds).every(e => e.hidden)).toBe(true);
    const result = watch(host, film, () => mission.state.phase !== 'playing', skipAt);
    film.dispose();
    return { ...result, stages, roles: film['film'].stage.roles.size, seconds: (world.tick - s.shutterAt) / 60, left: mission.controller!.result!(), ids: s.stationIds };
  } finally {
    world.dispose();
  }
}

test('she looks back, the shutter comes down, then it is dark; a key ends it at once and leaves the same game', async () => {
  const watched = await ending(),
    skipped = await ending(60);
  expect(watched.filmed).toBeGreaterThan(60 * (l5.metro.overS - 0.5));
  expect(watched.stages.at(-1)).toBeUndefined();
  expect(watched.roles).toBe(0);
  expect(skipped.filmed).toBeLessThan(62);
  expect(skipped.unseen).toBeGreaterThan(60 * 4);
  expect(skipped.hash).toBe(watched.hash);
  // The next level begins with everybody who waited below, to be seen there.
  const { stationOccupants, survivors } = watched.left as { stationOccupants: { id: number; hidden?: boolean }[]; survivors: string[] };
  expect(survivors).toHaveLength(5);
  expect(stationOccupants.map(e => e.id)).toEqual(watched.ids);
  expect(stationOccupants).toHaveLength(l5.metro.occupants);
  expect(stationOccupants.some(e => e.hidden)).toBe(false);
}, 180_000);

test('a live attacker on the stairs keeps the shutter open without being swept outside', async () => {
  const { world, mission } = await loadMission('L5', 1),
    s = mission.state.l5!,
    door = mission.def.anchors['l5-metro-shutter'],
    ai = world.systems.infected!;
  try {
    mission.completeObjective('emerge');
    for (let i = 0; i < 720; i++) world.update();
    mission.completeObjective('look');
    for (let i = 0; i < 360; i++) world.update();
    expect(s.phase).toBe('metro');
    const attacker = ai.active.find(e => !e.hidden && e.health.current > 0)!;
    const controller = l5Of(mission)!;
    for (const depth of [1.5, 3.8, 5.1]) {
      Object.assign(attacker.transform, { x: door.x, z: door.z - depth });
      controller['shutter']();
      expect(s.shutterAt).toBe(0);
      expect(attacker.transform.z).toBe(door.z - depth);
      expect(controller['intruder']()).toBe(true);
    }
  } finally {
    world.dispose();
  }
}, 180_000);
