/**
 * Squad Bravo (PO 2026-12-21): the siren calls 8 riflemen in two fireteams (first 4 ~5 s after the siren, second 4
 * ~15 s) who run in from Lakeshore and hold the Lakeshore post with the shared army rifle stats and ally AI.
 * They are mortal (ds-mortal-allies), visible on the radar as ally dots, and report losses on the radio. Not part of
 * the army's lines: the collapse director and the retreat never move them.
 */
import { l4 } from '../data';
import { dist, ticks } from '../../../core/maths';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { LevelFourWar } from '../LevelFourWar';
import { beyondPicture } from '../../../sim/missions/kit/emergence';
import { armySoldier } from './population';

function spawnFireteam(war: LevelFourWar, team: (typeof l4.opening.squad.fireteams)[number]): number[] {
  const o = war.outbreak(),
    Q = l4.opening.squad,
    face = { x: Q.face[0], z: Q.face[1] };
  // They run into the picture, wherever the courier stands when the siren calls them.
  const places = beyondPicture(
    war.world,
    team.posts.map((_, k) => ({ x: team.from[0] + (k % 2) * 1.1, z: team.from[1] + (k - 1.5) * 1.1 })),
    { x: team.posts[0][0], z: team.posts[0][1] },
  );
  return team.posts.map(([x, z], k) => {
    const at = places[k],
      post = war.snap({ x, z }, 0.35),
      id = armySoldier(war, o, at, post, face);
    const a = war.world.entities.get(id)!.civilian!.ally!;
    a.engaged = true;
    a.run = { ...post };
    a.radar = true;
    return id;
  });
}

/** On his way from beyond the picture to where his fireteam enters the fight: until there no infected picks him out. */
export function runsIn(squadIds: readonly number[] | undefined, e: EntitySnapshot): boolean {
  const run = e.civilian?.ally?.run,
    at = squadIds?.indexOf(e.id) ?? -1;
  if (!run || at < 0) return false;
  const teams = l4.opening.squad.fireteams,
    [x, z] = teams[at < teams[0].posts.length ? 0 : 1].from;
  return dist(e.transform, run) > dist({ x, z }, run);
}

export function updateSquad(war: LevelFourWar): void {
  const s = war.s,
    tick = war.world.tick,
    Q = l4.opening.squad;
  if (!s.sirenAt || s.phase === 'cellar' || s.phase === 'done') return;
  for (let i = s.squadTeams ?? 0; i < Q.fireteams.length; i++) {
    const team = Q.fireteams[i];
    if (tick < s.sirenAt + ticks(team.delayS)) break;
    const ids = spawnFireteam(war, team);
    s.squadIds = [...(s.squadIds ?? []), ...ids];
    s.squadTeams = i + 1;
    war.world.events.emit({ type: 'l4.squad', tick, phase: 'called', ids: [...ids], team: i });
    if (i === 0) war.mission.radio('L4.squad');
  }
  const ids = s.squadIds ?? [],
    live = ids.map(id => war.world.entities.get(id)).filter((e): e is NonNullable<typeof e> => war.human(e));
  if (!ids.length || !(s.squadTeams ?? 0)) return;
  const allSpawned = (s.squadTeams ?? 0) >= Q.fireteams.length;
  if (!s.squadInAt && allSpawned) {
    // Whoever ran in first is already fighting and steps about his post: they report when everybody is at his own.
    const placed = live.every(e => {
        const { run, post } = e.civilian!.ally!;
        return !run && dist(e.transform, post!) <= Q.arrivedM;
      }),
      lastDue = s.sirenAt + ticks(Q.fireteams[Q.fireteams.length - 1].delayS);
    if (placed || tick >= lastDue + ticks(Q.reportS)) {
      s.squadInAt = tick;
      war.world.events.emit({ type: 'l4.squad', tick, phase: 'arrived', ids: live.map(e => e.id) });
      war.mission.radio(live.length ? 'L4.squad-in' : 'L4.squad-lost');
      if (!live.length) s.squadLosses = ids.length;
    }
  }
  const dead = ids.length - live.length,
    before = s.squadLosses ?? 0;
  if (dead <= before) return;
  s.squadLosses = dead;
  war.world.events.emit({ type: 'l4.squad', tick, phase: 'loss', ids: live.map(e => e.id), alive: live.length });
  // On the way in nobody reports: they have no post to hold yet, and the arrival tells who made it.
  if (!s.squadInAt) return;
  const half = Q.fireteams.reduce((n, team) => n + team.posts.length, 0) / 2;
  war.mission.radio(!live.length ? 'L4.squad-lost' : before < half && dead >= half ? 'L4.squad-half' : 'L4.squad-loss');
}
