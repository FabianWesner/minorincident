import { dAtan2 } from '../../../core/deterministicMath';
import { breachLeg } from '../actorState';
/**
 * L4 collapse: burning cars, the collapse population, idle retirement, door stragglers, collapse emergence and the
 * descent into the cellar (bar, cellar update). Functions of the LevelFourWar controller.
 */
import { l4, l4CellarDistance, l4CollapseGroups, l4EncounterRoster, l4Pockets } from '../data';
import type { L4State } from '../state';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { Point } from '../../../sim/npc/types';
import { dist, ticks } from '../../../core/maths';
import type { LevelFourWar } from '../LevelFourWar';
import { reserveSlots } from './waves';
import { escapeDistance } from './line';
import { doorUsable } from '../../../sim/missions/kit/emergence';

/** Cars along the streets catch fire from the shockwave and the burning wreckage (E09 car explosions: fires persist). */
/** One car per call (staggered after the break, l4-collapse perf: the fuel-truck chain and three car blasts used to land in one frame). */
export function burnCars(war: LevelFourWar): void {
  const s = war.s,
    v = war.world.systems.vehicles;
  if (!v) {
    s.director.burnAt = 0;
    return;
  }
  // l4-fewer round 3: the car parked at the escape street's corner (-6, 43.3) burned 2 m from the route and its fire (radius 1.8 +
  // spread) sat on the courier's way out; the native bot died to it every ~6.6 s. Cars within 4 m of the escape route never burn.
  const offRoute = (p: Point) => escapeDistance(p) >= 4;
  const near = s.carIds
    .filter(id => v.cars.has(id) && !s.burning.includes(id) && offRoute(v.cars.get(id)!.entity.transform))
    .sort((a, b) => dist(v.cars.get(a)!.entity.transform, l4.map.centre) - dist(v.cars.get(b)!.entity.transform, l4.map.centre));
  if (near.length && s.burning.length < l4.collapse.burningCars) {
    v.damage(near[0], 99999);
    s.burning.push(near[0]);
  }
  s.director.burnAt = near.length > 1 && s.burning.length < l4.collapse.burningCars ? war.world.tick + ticks(0.7) : 0;
}

export function populateCollapse(war: LevelFourWar): void {
  const s = war.s;
  for (const [index, [x, z, size, reserved = 0, kind]] of l4CollapseGroups.entries()) {
    // Street mouths are authored emergence points too. Lakeshore's middle blocks
    // have no building door within 14 m, so the old door-only plan silently skipped them.
    for (let i = 0; i < size; i++)
      s.pendingDoor.push({
        id: 0,
        door: `l4-street-edge-${index}`,
        home: { x, z },
        reserved: i < reserved,
        ...(kind ? { roster: kind === 'alpha' && i > 0 ? ('heavy' as const) : kind } : {}),
      });
  }
}

/** Frees one cap slot for an authored street encounter: the idle regular farthest from the courier (never Alphas, authored arrivals or anything engaged). */
export function retireIdleFor(war: LevelFourWar): boolean {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    player = world.entities.get(1)!.transform;
  const authored = new Set<number>([...s.alphaIds, ...s.pendingDoor.map(q => q.id)]);
  // On the low tier (cap 80) the war fills the cap and nothing is idle; an unseen body 30 m or more away that is not in melee is as good (it cannot reach the courier before the encounter matters).
  let pick: EntitySnapshot | undefined,
    far = 40,
    farEngaged = 30,
    engaged: EntitySnapshot | undefined;
  for (const e of ai.active) {
    const b = e.infected;
    if (
      !b ||
      authored.has(e.id) ||
      e.health.current <= 0 ||
      e.corpse ||
      e.hidden ||
      e.emerging ||
      e.infectionRise ||
      b.recoverAt >= 0 ||
      b.scripted ||
      breachLeg(e) ||
      b.specialAttack ||
      e.combat?.attacking ||
      e.archetype === 'infected.alpha' ||
      b.human?.mode === 'bite' ||
      b.state === 'attack'
    )
      continue;
    const d = dist(e.transform, player),
      idle = (b.state === 'idle' || b.state === 'wander') && !['chase', 'bite'].includes(b.human?.mode ?? '');
    if (!ai.director.offscreen(e.transform, e.transform.y - 0.7)) continue;
    if (idle && d > far) {
      far = d;
      pick = e;
    } else if (!idle && d > farEngaged) {
      farEngaged = d;
      engaged = e;
    }
  }
  pick ??= engaged;
  if (!pick) return false;
  ai.release(pick);
  reserveSlots(war);
  return true;
}

/** A full war population already holds the stragglers: the nearest idle, unseen regular walks to the street home (0 if none). */
export function sendStraggler(
  war: LevelFourWar,
  q: L4State['pendingDoor'][number],
  claimed: Set<number>,
  p: { x: number; z: number },
): number {
  const { world } = war.mission,
    ai = war.infected;
  let id = 0;
  // A full war population already contains the stragglers. Send nearby unseen
  // regulars down the street on foot; retain their identity, HP and cap slots.
  let nearest = 60;
  for (const e of ai.active) {
    const b = e.infected?.human,
      d = dist(e.transform, q.home);
    if (
      e.health.current <= 0 ||
      e.archetype !== 'infected.runner' ||
      !b ||
      b.targetId === 1 ||
      b.mode === 'bite' ||
      e.infected!.state === 'attack' ||
      claimed.has(e.id) ||
      d >= nearest ||
      dist(e.transform, p) < l4.collapse.emergenceExclusionM ||
      !ai.director.offscreen(e.transform)
    )
      continue;
    nearest = d;
    id = e.id;
  }
  if (id) {
    const b = world.entities.get(id)!.infected!.human!;
    b.mode = 'wander';
    b.targetId = 0;
    b.hasGoal = false;
    // Own the walk to the street: camp gunfire otherwise pulls every
    // arrival back into the plaza before it reaches its authored home.
    world.entities.get(id)!.infected!.scripted = { ...q.home };
  }
  return id;
}

export function emergeCollapse(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    ai = war.infected,
    p = world.entities.get(1)!.transform;
  if (world.tick % 10 !== 0) return;
  const plaza = l4.map.plaza,
    onStreets = p.x < plaza.x0 || p.x > plaza.x1 || p.z < plaza.z0 || p.z > plaza.z1;
  const remaining = l4CellarDistance(p),
    claimed = new Set(s.pendingDoor.filter(q => q.id > 0).map(q => q.id));
  let spawned = 0;
  for (const q of s.pendingDoor) {
    const arrival = q.id > 0 ? world.entities.get(q.id) : undefined;
    if (arrival?.infected?.scripted) {
      // Release the approach for ordinary sight-driven combat at the street.
      if (dist(arrival.transform, q.home) < 1.5 || (dist(arrival.transform, p) < 16 && ai.nav.visible(arrival.transform, p, 0)))
        delete arrival.infected.scripted;
    }
    // PO 12-16 ("it's totally boring, I can't just walk there"): an authored street fight engages the courier when she passes its
    // home. Sight alone missed her: the heavy archetypes noticed nothing at 16 m in the side lane, and members that had run off
    // to fight soldiers were never called back. Every living member hunts her on the ordinary path.
    if (
      q.roster &&
      arrival?.infected &&
      arrival.health.current > 0 &&
      !arrival.hidden &&
      arrival.infected.pressureTarget?.id !== 1 &&
      dist(q.home, p) <= l4.collapse.encounterReachM
    )
      ai.press(arrival.id, 1, world.tick + ticks(30), 30);
    if (q.id !== 0 || spawned >= l4.collapse.pendingPerTick) continue;
    // The protected way out precedes the street encounters.
    const early = q.home.x === l4.collapse.egress[0] && q.home.z === l4.collapse.egress[1];
    // Passed groups must not claim the slots reserved for the streets ahead.
    const ahead = remaining - l4CellarDistance(q.home);
    // Existing camp stragglers need time to reach the next block on foot.
    // Authored street fights stand at their homes from the start of the collapse (out of view, 24 m away), so a courier who sprints out of the plaza cannot pass them before they exist.
    if (ahead < 0 || ahead > 72 || dist(q.home, p) > 72 || (!onStreets && !early && !q.roster)) continue;
    const a = war.anchor(q.door);
    if (!doorUsable(ai.director, a, p, l4.collapse.emergenceExclusionM)) continue;
    // After the war, the spare regular slots feed small street groups, still under the same cap.
    const keep = early ? 0 : q.home.z > 30 ? 4 : q.home.x > 0 ? 2 : 0;
    const roster = q.roster ? (q.roster === 'alpha' ? ['infected.alpha'] : l4EncounterRoster) : undefined;
    let id = war.emerge(a, false, keep, !!q.reserved, roster, !!q.roster),
      straggler = false;
    // Street-north encounters: a war population that still fills the cap yields one far, idle, unseen regular for each heavy/Alpha body.
    // PO 2026-12-16 ("when I walk to the cellar, there are zero zombies"): every street group, not only the heavy/Alpha ones, swaps in for
    // one far, idle, unseen body when the war still fills the cap (same count, but on her way).
    if (!id && retireIdleFor(war)) id = war.emerge(a, false, keep, !!q.reserved, roster, true);
    if (!id && onStreets && !q.reserved) {
      id = sendStraggler(war, q, claimed, p);
      straggler = !!id;
    }
    if (!id) continue;
    const e = world.entities.get(id)!,
      brain = e.infected!.human;
    q.id = id;
    spawned++;
    reserveSlots(war);
    claimed.add(id);
    if (brain) {
      brain.homeX = q.home.x;
      brain.homeZ = q.home.z;
      brain.leashM = 8;
      // The small groups watch their incoming street before ordinary wandering resumes.
      // Their human targets are acquired by the same sight/LOS rules as the outbreak.
      if (!straggler) {
        const yaw = early ? Math.PI : q.home.z < -30 ? 0 : q.home.z > 50 ? Math.PI * 0.75 : q.home.z > 30 ? Math.PI : -Math.PI / 2;
        e.transform.yaw = brain.lookYaw = yaw;
        brain.looking = true;
        brain.pauseUntil = world.tick + ticks(l4.collapse.streetLookS);
      }
    }
  }
  // Soldier pockets: three soldiers hold a street corner against a few infected (spawned out of view).
  for (const i of [...s.pockets]) {
    const pocket = l4Pockets[i],
      c = { x: pocket.at[0][0], z: pocket.at[0][1] };
    if (!doorUsable(ai.director, c, p, l4.collapse.emergenceExclusionM)) continue;
    const admitted = (s.pocketSpawned ??= {});
    const first = admitted[i] === undefined;
    admitted[i] ??= 0;
    const survivors = war
      .liveSoldiers()
      .filter(e => !s.hmgIds.includes(e.id))
      .sort((a, b) => dist(a.transform, c) - dist(b.transform, c))
      .slice(0, pocket.at.length);
    if (first)
      for (const [k, e] of survivors.entries()) {
        const [x, z] = pocket.at[k],
          ally = e.civilian!.ally;
        if (ally) {
          ally.post = { x, z };
          ally.hold = true;
          ally.engaged = true;
        }
      }
    // Keep every authored foe pending until admitted. A full live cap used
    // to discard the pocket after moving its soldiers, leaving them safe.
    for (let k = admitted[i]; k < 6; k++) {
      const id = war.emerge({ x: pocket.foes[0] - k * 0.9, z: pocket.foes[1] }, false, 0, true);
      if (!id) break;
      admitted[i]++;
      reserveSlots(war);
      ai.rush(id, c, world.tick + ticks(20));
    }
    if (admitted[i] === 6) s.pockets = s.pockets.filter(k => k !== i);
  }
}

/** Section 5.9: the player (and the corgi) go down alone; nobody and nothing follows (the yard is walled off, its nav island is unreachable). */
export function descend(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    tick = world.tick,
    player = world.entities.get(1)!;
  if (s.phase === 'cellar' || s.phase === 'done') return;
  const entry = war.anchor('l4-cellar-door');
  const campaign = world.systems.progression?.campaign;
  if (campaign) campaign.shelterEntry = { x: entry.x, z: entry.z, radius: entry.radius, yaw: entry.yaw ?? l4.cellar.outwardYaw };
  s.phase = 'cellar';
  s.descendAt = tick;
  s.soldiersAtCellar = war.liveSoldiers().length;
  const inn = war.anchor('l4-cellar-in'),
    brace = war.anchor('l4-brace');
  Object.assign(player.transform, { x: inn.x, z: inn.z, yaw: -dAtan2(brace.z - inn.z, brace.x - inn.x) });
  world.solids.admit(player, 'l4.cellar');
  world.physics.playerBody!.setTranslation(player.transform, true);
  world.physics.playerBody!.setNextKinematicTranslation(player.transform);
  Object.assign(world.previousPlayer!, player.transform);
  world.spatial.set(1, inn.x, inn.z);
  world.systems.player!.locomotion.reset();
  // The flames at the door stay outside. They went down with her, and she died of them where nothing burns.
  world.systems.combat!.status.end(player, 'burning');
  // A death down here is retried down here: with the run to the door still to do she would be walled in.
  war.mission.requestCheckpoint('cellar', inn);
  world.clearInput();
  for (const e of world.entities.iterate())
    if (e.companion) {
      const p = { x: inn.x + 1.2, z: inn.z - 0.6 };
      Object.assign(e.transform, p, { y: 0.3 + (world.systems.districts?.groundHeight(p.x, p.z) ?? 0) });
      e.hidden = false;
      world.solids.admit(e, 'l4.cellar');
      world.spatial.set(e.id, e.transform.x, e.transform.z);
    }
  // Anything that was chasing her loses her (she is out of reach and out of sight).
  for (const e of war.infected.active)
    if (e.infected?.human && dist(e.transform, inn) > 6) {
      const b = e.infected.human;
      b.homeX = e.transform.x;
      b.homeZ = e.transform.z;
      b.leashM = 8;
    }
  if (!war.mission.state.states.descended) war.mission.setState('descended', true);
  world.events.emit({ type: 'l4.descended', tick });
}

export function bar(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    tick = world.tick;
  if (s.barredAt) return;
  s.barredAt = tick;
  if (!war.mission.state.states.barred) war.mission.setState('barred', true);
  world.events.emit({ type: 'l4.doorBarred', tick });
  war.mission.radio('L4.twist');
}

/** Gunfire and blasts go on above for at least `battleAfterBarredS`; muffled by the cellar acoustic zone. */
export function cellarUpdate(war: LevelFourWar): void {
  const { world } = war.mission,
    s = war.s,
    tick = world.tick;
  if (!s.barredAt) return;
  if ((tick - s.barredAt) % 75 === 0) world.events.emit({ type: 'l4.battle', tick });
  if (!s.doneAt && tick - s.barredAt >= ticks(l4.cellar.battleAfterBarredS)) {
    s.doneAt = tick;
    s.phase = 'done';
    if (!war.mission.state.states.done) war.mission.setState('done', true);
  }
}
