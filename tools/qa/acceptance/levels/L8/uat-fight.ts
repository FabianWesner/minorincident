/**
 * g-l8-uat scripted arena fight (isolated, no level bot): stage L8 at ARENA, put the courier at a fixed spot and let her
 * hold WEAPON on the nearest live arena animal without moving. Reports when the fight engaged, the clear time, her hits,
 * and the damage the arena animals dealt her (absorbed by god mode unless MORTAL=1).
 *
 * Usage: ARENA=elephant [WEAPON=weapon.army-mg] [SPOT=inside|outside|x,z] [CAP=240] [SEED=1] [MORTAL=1] [DODGE=1] [LOG=1]
 *   node --import tsx/esm tools/qa/acceptance/levels/L8/uat-fight.ts
 */
import { loadL8, stageArena } from './uat-stage';
import { l8Of } from '../../../../../src/levels/L8/access';
import { l8Route, type L8BossId } from '../../../../../src/levels/L8/data/bosses';
import { emptyInput } from '../../../../../src/core/InputFrame';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';

export interface FightResult {
  arena: L8BossId;
  spot: { x: number; z: number };
  engagedAfterS: number | null;
  clearedAfterS: number | null;
  courierHits: number;
  animalHitsOnCourier: number;
  animalDamageOnCourier: number;
  telegraphs: number;
  died: boolean;
  minHp: number;
  movedS: number;
  hpLeft: string;
}

/** A point `depth` metres inside (positive) or outside (negative) the arena's entry gate. */
export function entryPoint(id: L8BossId, depth: number): { x: number; z: number } {
  const stage = l8Route.find(r => r.id === id)!;
  const gate = stage.entry ?? { x: 96, z: 39, halfX: 5, halfZ: 0.25 };
  const cx = (stage.zone.x0 + stage.zone.x1) / 2,
    cz = (stage.zone.z0 + stage.zone.z1) / 2;
  const ux = gate.halfX > gate.halfZ ? 0 : Math.sign(cx - gate.x),
    uz = gate.halfX > gate.halfZ ? Math.sign(cz - gate.z) : 0;
  return { x: gate.x + ux * depth, z: gate.z + uz * depth };
}

/** One input frame: the courier stands still and holds `weapon` on the nearest live animal of `ids`. */
export function holdOnNearest(w: SimWorld, ids: readonly number[], weapon: string): ReturnType<typeof emptyInput> {
  const p = w.entities.get(1)!;
  const live = ids
    .map(aid => w.entities.get(aid))
    .filter(e => !!e?.infected && e.health.current > 0 && !e.hidden)
    .sort(
      (a, b) =>
        Math.hypot(a!.transform.x - p.transform.x, a!.transform.z - p.transform.z) -
        Math.hypot(b!.transform.x - p.transform.x, b!.transform.z - p.transform.z),
    );
  const f = emptyInput(),
    g = live[0];
  if (g) {
    const slot = w.systems.combat!.runner.loadout.activeEntries().find(entry => entry.id === weapon);
    if (slot) {
      f.selectedSlot = slot;
      f[slot.side === 'LEFT' ? 'left' : 'right'].held = true;
    }
    const dx = g.transform.x - p.transform.x,
      dz = g.transform.z - p.transform.z,
      d = Math.hypot(dx, dz) || 1;
    f.aim = { x: dx / d, z: dz / d };
    f.aimPoint = { x: g.transform.x, z: g.transform.z };
    f.aimSource = 'pointer';
    f.strafe = true;
  }
  return f;
}

/** DODGE=1: like the playtest driver, sidestep a telegraphed move whose area reaches her (a throw within 16 m), and step
 * back from an animal closer than 6 m; she keeps firing. Returns whether she moved this frame. */
export function dodgeTelegraphs(
  w: SimWorld,
  ids: readonly number[],
  f: ReturnType<typeof emptyInput>,
  room?: { x0: number; z0: number; x1: number; z1: number },
): boolean {
  const moved = dodgeStep(w, ids, f);
  if (moved && room && f.move) {
    // Near a fence the retreat bends toward the middle of the enclosure (a player circles; she does not back into a corner).
    const p = w.entities.get(1)!.transform,
      edge = Math.min(p.x - room.x0, room.x1 - p.x, p.z - room.z0, room.z1 - p.z);
    if (edge < 5) {
      const cx = (room.x0 + room.x1) / 2 - p.x,
        cz = (room.z0 + room.z1) / 2 - p.z,
        cd = Math.hypot(cx, cz) || 1,
        k = (5 - edge) / 2.5,
        mx = f.move.x + (cx / cd) * k,
        mz = f.move.z + (cz / cd) * k,
        md = Math.hypot(mx, mz) || 1;
      f.move = { x: mx / md, z: mz / md };
    }
  }
  return moved;
}

function dodgeStep(w: SimWorld, ids: readonly number[], f: ReturnType<typeof emptyInput>): boolean {
  const p = w.entities.get(1)!;
  for (const id of ids) {
    const e = w.entities.get(id),
      a = e?.infected?.specialAttack;
    if (!e || e.health.current <= 0 || !a || a.stage !== 'telegraph') continue;
    const tx = e.transform.x - p.transform.x,
      tz = e.transform.z - p.transform.z,
      td = Math.hypot(tx, tz) || 1;
    if (td >= (/throw|debris/.test(a.move) ? 16 : a.area.radius + 4)) continue;
    // A travelling move (dash, charge, stampede, throw): step across its line. An area strike centred on the animal (pound,
    // slam, roar, stomp, swipe): back straight out of its ring, which a sidestep never leaves.
    const travels = !!a.destination && Math.hypot(a.destination.x - a.area.x, a.destination.z - a.area.z) > 1;
    if (travels || /throw|debris/.test(a.move)) {
      const side = a.attackId % 2 ? 1 : -1;
      f.move = { x: (-tz / td) * side, z: (tx / td) * side };
    } else f.move = { x: -tx / td, z: -tz / td };
    return true;
  }
  for (const id of ids) {
    const e = w.entities.get(id);
    if (!e?.infected || e.health.current <= 0) continue;
    const tx = e.transform.x - p.transform.x,
      tz = e.transform.z - p.transform.z,
      td = Math.hypot(tx, tz) || 1;
    // Kite: keep 6 m from any animal (a player backs off while firing, she does not stand in its reach).
    if (td < 6) {
      f.move = { x: -tx / td, z: -tz / td };
      return true;
    }
  }
  return false;
}

export async function scriptedFight(
  id: L8BossId,
  opts: {
    weapon?: string;
    spot?: { x: number; z: number };
    capS?: number;
    seed?: number;
    mortal?: boolean;
    dodge?: boolean;
    log?: boolean;
    world?: SimWorld;
    /** Called after every sim tick (probes that watch or nudge the animals). */
    onTick?: (w: SimWorld) => void;
  } = {},
): Promise<FightResult> {
  const w = opts.world ?? (await loadL8(opts.seed ?? 1));
  stageArena(w, id, { mortal: opts.mortal });
  const zoo = l8Of(w.systems.missions!)!,
    arena = zoo.state.arenas.find(a => a.id === id)!,
    p = w.entities.get(1)!;
  const stage = l8Route.find(r => r.id === id)!;
  const spot = opts.spot ?? entryPoint(id, (stage.depth ?? 5) + 3);
  w.solids.relocate(p, { ...spot, y: p.transform.y }, 'fixture.uat-fight', 3, false);
  const weapon = opts.weapon ?? 'weapon.army-mg',
    start = w.tick,
    cap = (opts.capS ?? 240) * 60;
  let engagedAt = 0,
    courierHits = 0,
    animalHits = 0,
    animalDamage = 0,
    telegraphs = 0,
    died = false,
    movedTicks = 0,
    minHp = Infinity;
  const mine = (sourceId: number | undefined) => arena.ids.includes(sourceId ?? -1);
  w.events.on('combat.hit', e => {
    if (e.type !== 'combat.hit') return;
    if (e.sourceId === 1 && arena.ids.includes(e.targetId) && e.amount > 0) courierHits++;
    if (e.targetId === 1 && mine(e.sourceId)) {
      animalHits++;
      animalDamage += e.amount;
    }
  });
  w.events.on('telegraph', e => {
    if (e.type === 'telegraph' && mine(e.sourceId ?? -1)) telegraphs++;
  });
  const godBefore = w.systems.combat!.damage.godAbsorbed;
  for (let i = 0; i < cap && arena.phase !== 3; i++) {
    if (arena.phase > 0 && !engagedAt) engagedAt = w.tick;
    if (p.health.current <= 0) {
      died = true;
      break;
    }
    const f = holdOnNearest(w, arena.ids, weapon);
    if (opts.dodge && dodgeTelegraphs(w, arena.ids, f, stage.zone)) movedTicks++;
    minHp = Math.min(minHp, p.health.current);
    w.applyInput(f, 'keyboard');
    w.update();
    opts.onTick?.(w);
    if (opts.log && (w.tick - start) % 300 === 0)
      console.log(
        't',
        ((w.tick - start) / 60).toFixed(0),
        'phase',
        arena.phase,
        arena.ids
          .map(aid => {
            const e = w.entities.get(aid)!;
            return `${aid}:${Math.max(0, e.health.current) | 0}@${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)} ${e.infected?.specialAttack?.move ?? e.infected?.state ?? e.civilian?.state}`;
          })
          .join(' '),
      );
  }
  if (!opts.mortal) animalDamage = Math.max(animalDamage, w.systems.combat!.damage.godAbsorbed - godBefore);
  return {
    arena: id,
    spot,
    engagedAfterS: engagedAt ? (engagedAt - start) / 60 : null,
    clearedAfterS: arena.phase === 3 ? (arena.endedAt - start) / 60 : null,
    courierHits,
    animalHitsOnCourier: animalHits,
    animalDamageOnCourier: Math.round(animalDamage),
    telegraphs,
    died,
    minHp: Math.round(minHp),
    movedS: Math.round(movedTicks / 6) / 10,
    hpLeft: arena.ids
      .map(aid => w.entities.get(aid))
      .map(
        e => `${e?.archetype?.replace(/^(infected|animal)\./, '') ?? '?'}:${Math.max(0, e?.health.current ?? 0) | 0}/${e?.health.max ?? 0}`,
      )
      .join(' '),
  };
}

if (process.argv[1]?.endsWith('uat-fight.ts')) {
  const id = (process.env.ARENA ?? 'elephant') as L8BossId;
  const spotArg = process.env.SPOT ?? 'inside';
  const spot =
    spotArg === 'inside'
      ? undefined
      : spotArg === 'outside'
        ? entryPoint(id, -6)
        : (([x, z]) => ({ x, z }))(spotArg.split(',').map(Number));
  const result = await scriptedFight(id, {
    weapon: process.env.WEAPON,
    spot,
    capS: Number(process.env.CAP ?? 240),
    seed: Number(process.env.SEED ?? 1),
    mortal: process.env.MORTAL === '1',
    dodge: process.env.DODGE === '1',
    log: process.env.LOG === '1',
  });
  console.log(JSON.stringify(result));
}
