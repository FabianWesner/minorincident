/** v3 D1: the native complete bot plays L8 up to the gorilla house; from the gorilla engagement on a "browser-like" courier
 * takes over: she walks to ~STAND m of the gorilla, plants and holds fire with WEAPON (no dodging), like tools/playtest's
 * ranged loop. Reports deaths, damage per gorilla move and how long each attempt lasted. DODGE=1 sidesteps telegraphs. */
import { runLevel } from '../../../../sim-runner/levels';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { l8Of } from '../../../../../src/levels/L8/access';
import { bossDetails } from '../../../../../src/levels/L8/actorState';
const seed = Number(process.argv[2] ?? 1808),
  tier = (process.env.TIER ?? 'low') as 'low' | 'high';
const weapon = process.env.WEAPON ?? 'weapon.army-mg',
  stand = Number(process.env.STAND ?? 4),
  dodge = process.env.DODGE === '1';
const capSeconds = Number(process.env.CAP ?? 360);
const dmg = new Map<string, number>(),
  deaths: string[] = [];
let report: Awaited<ReturnType<typeof runLevel>> | undefined;
let engagedAt = 0,
  attemptAt = 0,
  done = false;
try {
  report = await runLevel('L8', 'complete', seed, 1500, 'auto', undefined, undefined, 0, {
    quality: tier,
    stopWhen: w => done || (engagedAt > 0 && w.tick - engagedAt > capSeconds * 60),
    beforeBegin: w => {
      const apply = w.applyInput.bind(w);
      w.applyInput = (frame, scheme) => {
        const zoo = l8Of(w.systems.missions!)!,
          arena = zoo.state.arenas.find(a => a.id === 'gorilla')!;
        if (!engagedAt || arena.phase === 3) {
          apply(frame, scheme);
          return;
        }
        const p = w.entities.get(1)!,
          g = w.entities.get(arena.ids[0])!;
        if (p.health.current <= 0) {
          apply(emptyInput(), scheme);
          return;
        }
        const f = emptyInput(),
          dx = g.transform.x - p.transform.x,
          dz = g.transform.z - p.transform.z,
          d = Math.hypot(dx, dz) || 1;
        const slot = w.systems.combat!.runner.loadout.activeEntries().find(entry => entry.id === weapon);
        if (slot) {
          f.selectedSlot = slot;
          f[slot.side === 'LEFT' ? 'left' : 'right'].held = true;
        }
        f.aim = { x: dx / d, z: dz / d };
        f.aimPoint = { x: g.transform.x, z: g.transform.z };
        f.aimSource = 'pointer';
        f.strafe = true;
        const sp = g.infected?.specialAttack;
        if (dodge && sp?.stage === 'telegraph' && d < sp.area.radius + 2.5) f.move = { x: -dz / d, z: dx / d };
        else if (d > stand + 1) f.move = { x: dx / d, z: dz / d };
        apply(f, scheme);
      };
      w.events.on('combat.hit', e => {
        if (e.type !== 'combat.hit' || e.targetId !== 1 || e.amount <= 0 || !engagedAt) return;
        const s = w.entities.get(e.sourceId),
          key = `${s?.archetype ?? 'none'} ${e.actionId}`;
        dmg.set(key, (dmg.get(key) ?? 0) + e.amount);
        if (process.env.HITS)
          console.log(
            `hit t${e.tick} +${((e.tick - attemptAt) / 60).toFixed(1)}s ${e.actionId} ${e.amount | 0} hp->${w.entities.get(1)!.health.current | 0}`,
          );
      });
      w.events.on('mission.signal', e => {
        if (e.type === 'mission.signal' && e.name === 'l8.arena.gorilla.engaged' && !engagedAt) {
          engagedAt = attemptAt = w.tick;
          console.log('engaged t', w.tick);
        }
        if (e.type === 'mission.signal' && e.name === 'l8.arena.gorilla.cleared') {
          console.log('CLEARED after', ((w.tick - engagedAt) / 60).toFixed(0), 's');
          done = true;
        }
      });
      w.events.on('player.died', e => {
        const zoo = l8Of(w.systems.missions!)!,
          arena = zoo.state.arenas.find(a => a.id === 'gorilla')!,
          g = w.entities.get(arena.ids[0])!;
        deaths.push(
          `t${e.tick} attempt ${((e.tick - attemptAt) / 60).toFixed(0)}s gorilla hp ${g.health.current | 0} enraged=${!!bossDetails(g).enraged} phase=${arena.phase}`,
        );
        attemptAt = e.tick;
      });
    },
  });
} catch (error) {
  if (!String(error).includes('stopped')) throw error;
}
console.log('outcome', report?.outcome, 'deaths', deaths.length);
console.log(deaths.join('\n'));
console.log(
  [...dmg.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${v.toFixed(0).padStart(5)} ${k}`)
    .join('\n'),
);
process.exit(0);
