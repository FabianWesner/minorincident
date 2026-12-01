/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: why does a follower stand still? Usage: tier tick id... (accept complete policy). */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { actorRadius } from '../../../src/sim/world/SolidRegistry';
import { l8GateClosed } from '../../../src/levels/L8/data/bosses';
const tier = process.argv[2] as 'low' | 'high', at = Number(process.argv[3]), ids = process.argv.slice(4).map(Number);
const campaign = preset('L8-default'); campaign.settings.quality = tier; if (process.env.C1_SEED) campaign.seed = Number(process.env.C1_SEED);
await runLevel('L8', 'complete', 1, undefined, 'auto', campaign, undefined, 0, {
  quality: tier, stopWhen: (w: any) => w.tick > at + 1,
  onTick: (w: any) => {
    if (w.tick !== at) return;
    const p = w.entities.get(1).transform, nav = w.infected.nav, zoo = w.missions.l8.state, ctx = { arenas: zoo.arenas, sealed: !!zoo.sealedAt };
    console.log('gates', ['monkey.entry', 'monkey.exit', 'zebra.entry'].map(k => `${k}:${l8GateClosed(k, ctx)}`).join(' '));
    for (const [a, b] of [[[-23, 18.5], [-15, 18.5]], [[-23, 18.5], [-17, 22]], [[-23, 22], [-15, 18.5]]]) {
      const f = nav.nearestCell(a[0], a[1]), t = nav.nearestCell(b[0], b[1]), r: number[] = [];
      console.log('path', a, b, f, t, f >= 0 && t >= 0 && nav.path(f, t, r, 1e9) ? r.length : 'none');
    }
    let row = '';
    for (let z = 16; z <= 24; z += .5) { row += z.toFixed(1).padStart(5) + ' '; for (let x = -24; x <= -14; x += .5) row += nav.clear(x, z, .35) ? (nav.blocked[nav.cell(x, z)] ? '+' : '.') : '#'; row += '\n'; }
    console.log(row);
    for (const id of ids) {
      const e = w.entities.get(id), c = e.civilian, r = actorRadius(e);
      const dir = { x: (p.x - e.transform.x), z: (p.z - e.transform.z) }, d = Math.hypot(dir.x, dir.z); dir.x /= d; dir.z /= d;
      const sweeps = [[1, 0], [-1, 0], [0, 1], [0, -1], [dir.x, dir.z]].map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}:${w.solids.sweep(e, { x, z }, 1, r, false, false).toFixed(2)}/${w.solids.sweep(e, { x, z }, 1, r, false, true).toFixed(2)}`);
      const from = nav.nearestCell(e.transform.x, e.transform.z, r), to = nav.nearestCell(p.x, p.z), route: number[] = [];
      const ok = from >= 0 && to >= 0 && nav.path(from, to, route, 1e9);
      const bodies = [...w.entities.iterate()].filter((b: any) => b.id !== id && Math.hypot(b.transform.x - e.transform.x, b.transform.z - e.transform.z) < 2.5).map((b: any) => `${b.id}:${b.archetype}${b.corpse ? ':corpse' : ''}${b.health?.current <= 0 ? ':dead' : ''}@${b.transform.x.toFixed(1)},${b.transform.z.toFixed(1)}`);
      console.log(JSON.stringify({ tick: w.tick, id, at: [e.transform.x.toFixed(2), e.transform.z.toFixed(2)], r, state: c?.state, arenaWait: c?.survivor?.arenaWait, path: c?.path?.slice?.(0, 4), goal: c?.goal, pathIndex: c?.pathIndex,
        velocity: c?.velocity, clear: nav.clear(e.transform.x, e.transform.z, .35), fromCell: from, navPath: ok ? route.length : 'none', sweeps, bodies, blocking: w.solids.blockingBody?.(id)?.id }));
    }
  },
} as any).catch(() => undefined);
process.exit(0);
