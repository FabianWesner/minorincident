/** What a player gets to see of other people's minds: how often, how long, in the picture of the normal camera and within 20 m of her. The scripted bot plays natively.
 *   node --import tsx tools/qa/minds-census.ts [--seconds 180] [--seeds 1,2,3] [--whole] [--list] [L1 L2 ...]
 * `--whole` plays each level to its end, for the bot's deaths, damage and time beside the counts of the first seconds. */
import '../../src/levels/install';
import { cameraFraming } from '../../src/data/cameraFraming';
import { feelingsOf } from '../../src/sim/character/character';
import { levelIds, type LevelId } from '../../src/sim/level/level';
import type { SimWorld } from '../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../src/sim/world/types';
import { runLevel } from '../sim-runner/levels';
import { LevelRunStopped } from '../sim-runner/load';

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const value = (name: string, or: string) => { const i = args.indexOf(name); return i < 0 ? or : args.splice(i, 2)[1]; };
const whole = flag('--whole'), list = flag('--list'), seconds = Number(value('--seconds', '180')), seeds = value('--seeds', '1,2,3').split(',').map(Number);
const levels = (args.length ? args : levelIds) as LevelId[];

/** The picture on a 16:9 screen at the usual zoom, a twentieth off each edge. */
function inPicture(dx: number, dz: number) {
  const { polar, radiusM, fovDeg } = cameraFraming, half = Math.tan((fovDeg * Math.PI) / 360);
  const toward = (dx + dz) / Math.SQRT2, right = (dx - dz) / Math.SQRT2;
  const depth = radiusM - Math.sin(polar) * toward - Math.cos(polar) * 0.7, up = Math.sin(polar) * 0.7 - Math.cos(polar) * toward;
  return depth > 1 && Math.abs(up) < 0.95 * half * depth && Math.abs(right) < 0.95 * half * depth * (16 / 9);
}
type Scene = { kind: string; who: string; from: number; last: number; seen: number };
const readable: Record<string, number> = { deed: 2, together: 2, help: 2, cheer: 0.5, freeze: 1, along: 1, called: 0.4, call: 1.2, circle: 1.2, flank: 1.2, wait: 0.6, 'fall back': 0.6, hide: 1, rush: 0.6, flee: 1 };
const kinds = Object.keys(readable);

function kindOf(world: SimWorld, e: EntitySnapshot): [string, string] | undefined {
  const m = e.mind, tick = world.tick;
  if (e.infected?.human?.cueUntil && world.entities.get(e.infected.human.cueSource)?.mind?.intent === 'call') return ['called', `${e.id}`];
  if (!m || (!e.infected && tick - feelingsOf(e).at > 12)) return;
  if (m.intent === 'attack together') return ['together', `on ${m.target}`];
  if (m.intent === 'fetch' && m.partner) return ['along', `${Math.min(e.id, m.partner)}+${Math.max(e.id, m.partner)}`];
  if (m.intent === 'flee' && m.partner && world.entities.get(m.partner)?.mind?.partner === e.id) return ['along', `${Math.min(e.id, m.partner)}+${Math.max(e.id, m.partner)}`];
  return [m.intent, `${e.id}`];
}

for (const level of levels) {
  const sums = new Map<string, number[]>(), bots: string[] = [];
  for (const seed of seeds) {
    const open = new Map<string, Scene>(), scenes: Scene[] = [];
    let ticks = 0, kills = 0, theirs = 0, residents = 0, people = 0;
    const report = await runLevel(level, 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
      stopWhen: () => !whole && ticks >= seconds * 60,
      beforeBegin: world => {
        world.events.on('combat.kill', event => {
          const { sourceId, targetId } = event as unknown as { sourceId: number; targetId: number };
          const at = world.entities.get(targetId), by = world.entities.get(sourceId), her = world.entities.get(1)!.transform;
          if (!at?.infected || Math.hypot(at.transform.x - her.x, at.transform.z - her.z) > 20) return;
          kills++;
          if (by?.civilian && !by.civilian.ally && !by.civilian.survivor) theirs++;
        });
      },
      onTick: world => {
        if (++ticks > seconds * 60 || world.systems.missions?.state.phase === 'result') return;
        const her = world.entities.get(1)!.transform;
        for (const e of world.entities.iterate()) {
          if ((!e.infected && !e.civilian) || e.hidden || e.health.current <= 0) continue;
          const dx = e.transform.x - her.x, dz = e.transform.z - her.z;
          if (Math.hypot(dx, dz) > 20 || !inPicture(dx, dz)) continue;
          if (e.civilian?.panic && !e.civilian.ally && !e.civilian.survivor && ['alarmed', 'flee'].includes(e.civilian.state)) { residents++; if (e.mind) people++; }
          const at = kindOf(world, e);
          if (!at) continue;
          // `deed`: everybody who takes on the same infected, together or alone, is one scene.
          for (const [kind, who] of ['together', 'help'].includes(at[0]) ? [at, ['deed', `on ${e.mind!.target}`]] : [at]) {
            const key = `${kind} ${who}`, s = open.get(key);
            if (s && ticks - s.last <= 30) { if (s.last !== ticks) s.seen++; s.last = ticks; }
            else { const fresh = { kind, who, from: ticks, last: ticks, seen: 1 }; open.set(key, fresh); scenes.push(fresh); }
          }
        }
      },
    }).catch((error: unknown) => { if (error instanceof LevelRunStopped) return; throw error; });
    const row = kinds.map(kind => scenes.filter(s => s.kind === kind && s.seen >= readable[kind] * 60).length);
    for (const [i, kind] of kinds.entries()) (sums.get(kind) ?? sums.set(kind, []).get(kind)!).push(row[i]);
    bots.push(`seed ${seed}: ${report ? `${report.outcome}, deaths ${report.deaths}, damage ${report.damageTaken.toFixed(0)}, time ${report.time.toFixed(0)}` : 'stopped'}; kills near her ${kills}, by residents ${theirs}; alarmed in the picture ${(residents / 60).toFixed(0)} s, with a plan ${(people / 60).toFixed(0)} s`);
    if (list) for (const s of scenes) if (!['rush', 'flee'].includes(s.kind) && s.seen > 12) console.log(`  ${level} seed ${seed} t=${s.from} ${s.kind} ${s.who}: ${(s.seen / 60).toFixed(1)} s`);
  }
  console.log(`${level}, first ${seconds} s, scenes long enough to read (seeds ${seeds.join(',')})`);
  console.log('  ' + [...sums].map(([kind, n]) => `${kind} ${n.join('/')}`).join('  '));
  for (const line of bots) console.log('  ' + line);
}
process.exit(0);
