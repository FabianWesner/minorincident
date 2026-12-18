import { arenaBoss } from '../../../../../src/levels/L8/actorState';
/** L8-11 fairness probe, generalised from l8-gorilla-standshoot.ts: the native complete bot plays L8 up to ARENA's engagement; from then on
 * a "browser-like" courier holds WEAPON on the nearest live arena animal from ~STAND m (no dodging, like tools/playtest's ranged loop;
 * DODGE=1 sidesteps telegraphs). Reports deaths (with the arena's HP left), damage per source move, and the clear time.
 * Usage: ARENA=lion TIER=high node --import tsx/esm tools/qa/acceptance/levels/L8/l8-arena-standshoot.ts [seed] */
import { runLevel } from '../../../../sim-runner/levels';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { l8Of } from '../../../../../src/levels/L8/access';
const seed = Number(process.argv[2] ?? 1808),
  tier = (process.env.TIER ?? 'low') as 'low' | 'high',
  arenaId = process.env.ARENA ?? 'lion';
// DODGE=2 also sidesteps a throw wind-up at any range up to 16 m (the tools/playtest driver policy).
const weapon = process.env.WEAPON ?? 'weapon.army-mg',
  stand = Number(process.env.STAND ?? 4),
  dodge = !!process.env.DODGE && process.env.DODGE !== '0',
  dodgeThrows = process.env.DODGE === '2';
const capSeconds = Number(process.env.CAP ?? 360);
const dmg = new Map<string, number>(),
  deaths: string[] = [],
  vis = new Map<string, { seen: number; all: number }>();
let report: Awaited<ReturnType<typeof runLevel>> | undefined;
let engagedAt = 0,
  attemptAt = 0,
  done = false,
  endAt = 0;
// Pressure: telegraphed moves by arena animals, hits on her, hits on others (survivors/allies), per minute of fight.
const pressure = { tells: 0, herHits: 0, herDmg: 0, otherHits: 0, otherDmg: 0, otherKinds: new Map<string, number>() };
try {
  report = await runLevel('L8', 'complete', seed, 1500, 'auto', undefined, undefined, 0, {
    quality: tier,
    stopWhen: w => done || (engagedAt > 0 && w.tick - engagedAt > capSeconds * 60),
    beforeBegin: w => {
      const apply = w.applyInput.bind(w);
      const arenaOf = () => l8Of(w.systems.missions!)!.state.arenas.find(a => a.id === arenaId)!;
      const hpLeft = () =>
        arenaOf()
          .ids.map(id => w.entities.get(id))
          .map(e => `${e?.archetype?.replace('infected.', '') ?? '?'}:${Math.max(0, e?.health.current ?? 0) | 0}`)
          .join(' ');
      w.applyInput = (frame, scheme) => {
        const arena = arenaOf();
        // NATIVE=1: the complete bot keeps playing (its own dodging); only the deaths and hits are counted.
        if (!engagedAt || arena.phase === 3) {
          apply(frame, scheme);
          return;
        }
        const p = w.entities.get(1)!;
        // KILL_AT=<s>: the courier dies that many seconds after the engagement (retry check); POS=1 logs the animals every 5 s.
        if (process.env.KILL_AT && w.tick === engagedAt + Number(process.env.KILL_AT) * 60) p.health.current = 0;
        if (process.env.POS && (w.tick - engagedAt) % 300 === 0)
          console.log(
            'pos',
            w.tick,
            arena.phase,
            arena.ids
              .map(id => {
                const e = w.entities.get(id);
                return e
                  ? `${id}:${e.health.current | 0}@${e.transform.x.toFixed(0)},${e.transform.z.toFixed(0)}:${e.infected?.state ?? e.civilian?.state}${e.hidden ? ':hidden' : ''}`
                  : `${id}:gone`;
              })
              .join(' '),
            'p',
            p.transform.x.toFixed(0),
            p.transform.z.toFixed(0),
          );
        // VIS=1: how often the playtest eyes (testApi input.visible = NavGrid.visible from the courier, radius 0) would see each live animal.
        if (process.env.VIS)
          for (const id of arena.ids) {
            const e = w.entities.get(id);
            if (!e?.infected || e.health.current <= 0) continue;
            const k = arenaBoss(e)?.roof || e.transform.y > 2 ? 'ledge' : 'floor',
              seen = !!w.systems.infected!.nav.visible(p.transform, e.transform, 0),
              row = vis.get(k) ?? { seen: 0, all: 0 };
            row.all++;
            if (seen) row.seen++;
            vis.set(k, row);
            if (!seen && k === 'floor' && (w.tick - engagedAt) % 120 === 0)
              console.log(
                'unseen',
                w.tick,
                `g@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} clear=${w.systems.infected!.nav.clear(e.transform.x, e.transform.z, 0)} p@${p.transform.x.toFixed(1)},${p.transform.z.toFixed(1)} d=${Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z).toFixed(1)}`,
              );
          }
        if (process.env.NATIVE) {
          apply(frame, scheme);
          return;
        }
        if (p.health.current <= 0) {
          apply(emptyInput(), scheme);
          return;
        }
        const live = arena.ids
          .map(id => w.entities.get(id)!)
          .filter(e => e?.infected && e.health.current > 0)
          .sort(
            (a, b) =>
              Math.hypot(a.transform.x - p.transform.x, a.transform.z - p.transform.z) -
              Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z),
          );
        const g = live[0];
        if (!g) {
          apply(frame, scheme);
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
        const threat = live.find(e => e.infected!.specialAttack?.stage === 'telegraph');
        if (dodge && threat) {
          const tx = threat.transform.x - p.transform.x,
            tz = threat.transform.z - p.transform.z,
            td = Math.hypot(tx, tz) || 1;
          if (
            td <
            (dodgeThrows && /throw|debris/.test(threat.infected!.specialAttack!.move)
              ? 16
              : threat.infected!.specialAttack!.area.radius + 4)
          )
            f.move = { x: -tz / td, z: tx / td };
        } else if (d > stand + 1) f.move = { x: dx / d, z: dz / d };
        apply(f, scheme);
      };
      const isArena = (id: number) => arenaOf().ids.includes(id);
      w.events.on('telegraph', e => {
        if (e.type === 'telegraph' && engagedAt && !done && isArena(e.sourceId ?? -1)) pressure.tells++;
      });
      w.events.on('combat.hit', e => {
        if (e.type === 'combat.hit' && engagedAt && !done && e.amount > 0 && isArena(e.sourceId ?? -1)) {
          if (e.targetId === 1) {
            pressure.herHits++;
            pressure.herDmg += e.amount;
          } else {
            const t = w.entities.get(e.targetId);
            pressure.otherHits++;
            pressure.otherDmg += e.amount;
            const k = t?.civilian?.ally
              ? 'ally'
              : t?.civilian?.survivor
                ? 'survivor'
                : t?.civilian
                  ? 'civilian'
                  : t?.companion
                    ? 'companion'
                    : (t?.archetype ?? '?');
            pressure.otherKinds.set(k, (pressure.otherKinds.get(k) ?? 0) + 1);
          }
          endAt = e.tick;
        }
        if (e.type !== 'combat.hit' || e.targetId !== 1 || e.amount <= 0 || !engagedAt || done) return;
        const s = w.entities.get(e.sourceId),
          key = `${s?.archetype ?? 'none'} ${e.actionId}`;
        dmg.set(key, (dmg.get(key) ?? 0) + e.amount);
        if (process.env.HITS)
          console.log(
            `hit t${e.tick} +${((e.tick - attemptAt) / 60).toFixed(1)}s ${key} ${e.amount | 0} hp->${w.entities.get(1)!.health.current | 0} src y=${s?.transform.y.toFixed(1)}${arenaBoss(s)?.roof ? ' LEDGE' : ''} d=${s ? Math.hypot(s.transform.x - w.entities.get(1)!.transform.x, s.transform.z - w.entities.get(1)!.transform.z).toFixed(1) : '?'}${arenaId === 'elephant' ? ` hale-keys=${!!w.systems.missions!.state.states['hale-keys']}` : ''}`,
          );
      });
      w.events.on('mission.signal', e => {
        if (e.type !== 'mission.signal') return;
        if (e.name === 'l8.elephant-wall-breach') console.log('wall breach t', e.tick);
        if (e.name.endsWith('.raid') || e.name.endsWith('.lob')) console.log('raid', e.name, 't', e.tick, 'actor', e.actorId);
        if (e.name === `l8.arena.${arenaId}.engaged` && !engagedAt) {
          engagedAt = attemptAt = w.tick;
          // ENTRY_HP=<hp>: the courier enters the engagement with that much health (the browser runs arrive at 25-30 HP).
          if (process.env.ENTRY_HP) w.entities.get(1)!.health.current = Number(process.env.ENTRY_HP);
          console.log('engaged t', w.tick, hpLeft(), 'courier hp', w.entities.get(1)!.health.current | 0);
        }
        // ARRIVE_HP=<hp>: the courier leaves the previous arena with that much health (browser-like arrival); KIT=1 logs pickups.
        if (process.env.ARRIVE_HP && !engagedAt && e.name.startsWith('l8.arena.') && e.name.endsWith('.cleared')) {
          w.entities.get(1)!.health.current = Number(process.env.ARRIVE_HP);
          console.log('arrive hp set', e.name, w.tick);
        }
        if (e.name === `l8.arena.${arenaId}.cleared` && engagedAt) {
          console.log('CLEARED after', ((w.tick - engagedAt) / 60).toFixed(0), 's');
          done = true;
          endAt = w.tick;
        }
      });
      w.events.on('pickup.collected', e => {
        if (e.type === 'pickup.collected' && 'kind' in e)
          console.log(
            'pickup',
            e.kind,
            't',
            e.tick,
            'courier hp',
            w.entities.get(1)!.health.current | 0,
            'at',
            w.entities.get(1)!.transform.x.toFixed(1),
            w.entities.get(1)!.transform.z.toFixed(1),
          );
      });
      w.events.on('player.died', e => {
        if (!engagedAt || done) return;
        deaths.push(`t${e.tick} attempt ${((e.tick - attemptAt) / 60).toFixed(0)}s phase=${arenaOf().phase} ${hpLeft()}`);
        attemptAt = e.tick;
      });
      if (process.env.RESTORE) w.events.on('mission.checkpoint.restored' as never, () => console.log('restored', hpLeft()));
    },
  });
} catch (error) {
  if (!String(error).includes('stopped')) throw error;
}
console.log('arena', arenaId, 'tier', tier, 'outcome', report?.outcome, 'deaths', deaths.length);
{
  const min = Math.max(1 / 60, (done ? endAt - engagedAt : capSeconds * 60) / 3600);
  console.log(
    `pressure per min (fight ${(min * 60).toFixed(0)} s): telegraphs ${(pressure.tells / min).toFixed(1)}, hits on her ${(pressure.herHits / min).toFixed(1)} (${(pressure.herDmg / min).toFixed(0)} HP), hits on others ${(pressure.otherHits / min).toFixed(1)} (${(pressure.otherDmg / min).toFixed(0)} HP) ${JSON.stringify(Object.fromEntries(pressure.otherKinds))}`,
  );
}
if (process.env.VIS) console.log('eyes visibility', JSON.stringify(Object.fromEntries(vis)));
console.log(deaths.join('\n'));
console.log(
  [...dmg.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${v.toFixed(0).padStart(5)} ${k}`)
    .join('\n'),
);
process.exit(0);
