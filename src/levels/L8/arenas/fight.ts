import {
  arenaBoss,
  bossDetails,
  carrierTarget,
  clearCarrierTarget,
  setBossScattered,
  setCarrierTarget,
  editBossDetails,
} from '../actorState';
/**
 * L8 arena fight flow: one arena's tick (cast, engage, fight) and its clear. Functions of the L8BossArenas controller
 * (src/levels/L8/L8BossArenas.ts).
 */
import { l8BossArenas, l8EncounterGates, l8Route, inRect } from '../data/bosses';
import type { EntitySnapshot } from '../../../sim/world/types';
import { isHealthySurvivor } from '../../../sim/npc/types';
import { actorRadius } from '../../../sim/world/SolidRegistry';
import { dist } from '../../../core/maths';
import { l8Of } from '../access';
import { dHypot, dAtan2 } from '../../../core/deterministicMath';
import type { L8BossArenas, L8ArenaState } from '../L8BossArenas';
import { observeMotion } from './tactics';
import { start } from './moves';
import { courierNoticed } from './awareness';
import { arenaWave } from '../zoo/gates';

/** How far an animal out of its enclosure may be from her before it gives up the chase and walks home (PO 2026-12-16). */
export const arenaChaseM = 25;
/** Elephant fight waves (PO 2026-12-16): first after `firstS`, then `size` runners every `everyS`, `max` in all. */
export const elephantWave = { firstS: 6, everyS: 10, size: 5, max: 20 } as const;

/** One arena tick: the doorway and follower state, the elephant housing, then the cast and the fight. */
export function updateArena(arenas: L8BossArenas, arena: L8ArenaState, w: L8BossArenas['w'], player: EntitySnapshot): void {
  if (arena.phase === 3) return;
  const def = l8BossArenas.find(a => a.id === arena.id)!;
  const previous = arenas.state[arenas.state.indexOf(arena) - 1];
  const routeOpen = previous ? previous.phase === 3 : !!l8Of(arenas.mission)!.state.sealedAt;
  const stage = l8Route.find(r => r.id === arena.id)!,
    inZone = inRect(player.transform, stage.zone);
  // The gorilla house starts the fight only once she is well inside (not from the doorway, where the MG deleted it in 4 s).
  const deep = inZone && (!stage.depth || !stage.entry || dist(player.transform, stage.entry) >= stage.depth);
  const entryGate = stage.entry ?? (arena.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
  const cast = l8Of(arenas.mission)!.state;
  const followers = [
    ...l8Of(arenas.mission)!.followers(),
    ...[cast.haleId, cast.reyesId, ...cast.guards]
      .map(id => w.entities.get(id))
      .filter((e): e is EntitySnapshot => isHealthySurvivor(e) && e.passengerOf === undefined),
  ];
  // PO 2026-12-16 ("even the soldiers can join and help me fighting"): soldiers may stand in the cage; only civilians and
  // the corgi hold the fight start and the commit (`armed`).
  const soldier = (e: EntitySnapshot) => e.civilian?.ally?.role === 'soldier';
  // A body still standing in the entry doorway counts as inside (c1-fix: the corgi at the gate line).
  const doorway = (e: EntitySnapshot) =>
    !!entryGate &&
    Math.abs(e.transform.x - entryGate.x) <= entryGate.halfX + actorRadius(e) + 0.3 &&
    Math.abs(e.transform.z - entryGate.z) <= entryGate.halfZ + actorRadius(e) + 0.3;
  const inside = (e: EntitySnapshot) => inRect(e.transform, stage.zone) || doorway(e);
  const followersInside =
    followers.some(e => !soldier(e) && inside(e)) ||
    [...w.entities.iterate()].some(e => !!e.companion && e.passengerOf === undefined && !e.hidden && inside(e));
  // PO 2026-11-25: "they should all be zombies ... at the moment when the zombie attack starts". Every zoo
  // animal turns with the breach; the fight itself still starts when the courier enters its cage.
  for (const id of arena.ids) {
    const e = w.entities.get(id);
    if (e?.civilian && !e.infection && e.health.current > 0 && e.civilian.state !== 'grabbed')
      w.systems.npcs!.civilians.outbreak!.infect(e, arena.carrier || 1);
  }
  // The elephant has turned at the breach, but the yard encounter waits
  // until the preceding enclosures are clear.
  // PO 2026-11-30 ('The elephant only appears after I went on the yellow circle ... Why is it not there the whole time?'):
  // the turned bull is moved once, at the outbreak (the courier is at the plaza, far out of view), from its west house to the
  // strip pocket behind the yard's breakable north wall (89, 42). It paces and rams there in sight of the whole approach
  // from the gorilla house, and the fight starts from where it stands (no relocation at the engagement).
  if (arena.id === 'elephant' && arena.phase === 0 && !arena.housed) {
    const bull = w.entities.get(arena.ids[0]);
    if (
      bull?.infected &&
      bull.health.current > 0 &&
      !bull.emerging &&
      !bull.infectionRise &&
      dist(player.transform, { x: 89, z: 42 }) > 40 &&
      w.solids.relocate(bull, { x: 89, z: 42, y: 0.7 }, 'l8.elephant-yard-pen', 2)
    ) {
      arena.housed = true;
      bull.infected.path.length = 0;
      bull.infected.goal = -1;
      if (arenaBoss(bull)) delete editBossDetails(bull).pace;
    }
  }
  if (arena.id === 'elephant' && !routeOpen) return;
  const ctx = { def, routeOpen, inZone, deep, entryGate, followersInside };
  const roster = arenaCast(arenas, arena, w, player, ctx);
  if (!roster) return;
  const { healthy, live } = roster;
  if (!arena.phase) return;
  arenaFight(arenas, arena, w, ctx, healthy, live);
}

/** Carriers walk residents to the animals, the empty-cage clear, and the fight start when the courier is deep inside (null: arena done). */
export function arenaCast(
  arenas: L8BossArenas,
  arena: L8ArenaState,
  w: L8BossArenas['w'],
  player: EntitySnapshot,
  ctx: {
    def: (typeof l8BossArenas)[number];
    routeOpen: boolean;
    inZone: boolean;
    deep: boolean;
    entryGate: { x: number; z: number; halfX: number; halfZ: number } | undefined;
    followersInside: boolean;
  },
) {
  const { def, routeOpen, inZone, deep, entryGate, followersInside } = ctx;
  observeMotion(arenas, arena, player);
  const healthy = arena.ids.map(id => w.entities.get(id)).filter(e => e?.civilian && !e.infection && e.health.current > 0);
  // Residents physically walk from real tunnels to animals; a player can interrupt every grab.
  if (arena.carrier && (w.entities.get(arena.carrier)?.health.current ?? 0) <= 0) {
    arena.carrier = 0;
    arena.carrierRetryAt = w.tick + 300;
  }
  if (!arena.carrier && healthy.length && w.tick >= (arena.carrierRetryAt ?? 0) && (routeOpen || arena.id === 'flamingo'))
    arena.carrier =
      arena.id === 'flamingo' && !l8Of(arenas.mission)!.state.animalBiteStarted
        ? 0
        : arena.id === 'flamingo' && (w.entities.get(l8Of(arenas.mission)!.state.animalInterceptionId)?.health.current ?? 0) > 0
          ? l8Of(arenas.mission)!.state.animalInterceptionId
          : (l8Of(arenas.mission)!.arenaCarriers(healthy[0]!.id)[0] ?? 0);
  const carrier = w.entities.get(arena.carrier),
    victim = healthy[0];
  if (carrier?.infected && carrier.health.current > 0 && !carrier.emerging && victim) {
    if (carrierTarget(carrier) !== victim.id) {
      w.systems.infected!.pursueTarget(carrier.id, victim.id);
      setCarrierTarget(carrier, victim.id);
    }
    if (dist(carrier.transform, victim.transform) < 1.8 && victim.civilian!.state !== 'grabbed')
      w.systems.npcs!.civilians.outbreak!.grab(victim, carrier);
  }
  const live = arena.ids.map(id => w.entities.get(id)).filter((e): e is EntitySnapshot => !!e?.infected && e.health.current > 0);
  if (arena.id === 'elephant' && arena.phase === 1) {
    const elephant = w.entities.get(arena.ids[0]);
    if (elephant?.emerging && w.tick - arena.startedAt >= 60) elephant.emerging = false;
  }
  if (arena.phase === 0 && arena.ids.every(id => (w.entities.get(id)?.health.current ?? 0) <= 0)) {
    arena.phase = 3;
    arena.endedAt = w.tick;
    arenas.signal(arena, 'cleared');
    cleared(arenas, arena);
    return null;
  }
  // The fight starts when the courier steps into the enclosure (the next one on the route), never from a distance. An animal that no
  // tunnel runner could reach through the closed gates turns the moment the courier is among them.
  if (
    arena.phase === 0 &&
    routeOpen &&
    deep &&
    !followersInside &&
    !live.length &&
    !arena.ids.some(id => !!w.entities.get(id)?.infection) &&
    healthy.length
  ) {
    arena.zoneAt ??= w.tick;
    if (w.tick - arena.zoneAt >= 150) for (const e of healthy) w.systems.npcs!.civilians.outbreak!.infect(e!, arena.carrier || 1);
  }
  // Finish any visible first infection before the flock fight begins; a
  // later bird turns without a collapse/rise once the encounter is active.
  const flockTurning = arena.id === 'flamingo' && arena.ids.some(id => !!w.entities.get(id)?.infection);
  // PO UAT 7: an animal that sees or hears her, or that she hits, starts the fight wherever she stands (like an ordinary
  // infected noticing her). Stepping deep into the cage alone still starts it as before.
  const noticed = arena.phase === 0 && routeOpen && live.length > 0 && courierNoticed(w, arena.awareAt, live, player);
  if (
    arena.phase === 0 &&
    routeOpen &&
    live.length &&
    (deep || noticed) &&
    // A follower in the cage or its doorway still holds the start: the fight must not begin around a member of the group.
    !followersInside &&
    !flockTurning &&
    !l8Of(arenas.mission)!.protecting()
  )
    engageArena(arenas, arena, w, player, def, live);
  if (
    arena.phase > 0 &&
    !arena.armed &&
    !followersInside &&
    inZone &&
    entryGate &&
    dHypot(player.transform.x - entryGate.x, player.transform.z - entryGate.z) >= 5
  )
    arena.armed = true;
  return { healthy, live };
}

/** The fight starts: phase one, the gorilla's opening charge, the elephant's yard breach (and a field kit for a hurt courier), the checkpoint. */
export function engageArena(
  arenas: L8BossArenas,
  arena: L8ArenaState,
  w: L8BossArenas['w'],
  player: EntitySnapshot,
  def: (typeof l8BossArenas)[number],
  live: EntitySnapshot[],
): void {
  arena.phase = 1;
  arena.startedAt = w.tick;
  arena.nextAt = w.tick + 90;
  arena.armed = false;
  // The gorilla opens with a charge-and-pound (cycle 3), not a roar from across the house.
  if (arena.id === 'gorilla') {
    arena.cycle = 2;
    arena.nextAt = w.tick + 20;
  }
  if (arena.id === 'elephant') {
    // The old elephant breaks into the vehicle yard for the final stand;
    // preserve the turned animal's entity and health for the whole fight.
    const elephant = live[0]!;
    const breached =
      dist(elephant.transform, { x: 89, z: 42 }) <= 8 ||
      w.solids.relocate(elephant, { x: 89, z: 42, y: 0.7 }, 'l8.elephant-wall-breach', 2);
    if (breached) {
      elephant.emerging = true;
      elephant.infected!.path.length = 0;
      elephant.infected!.goal = -1;
      // PO 2026-11-30: the housed bull breaks out of its pocket through the yard's north wall (88, 46) into the open yard, so the
      // fight is in the yard, not in the entry strip beside her (browser: the strip start cost 5 deaths in 150 s).
      const target = arena.housed ? { x: 88, z: 51 } : player.transform,
        dx = target.x - elephant.transform.x,
        dz = target.z - elephant.transform.z,
        d = dHypot(dx, dz) || 1;
      elephant.transform.yaw = -dAtan2(dz, dx);
      // L8-11 (probe: this opening charge hit her 1.2 s after the engagement, 70 HP, while the camera was on Hale's cinematic):
      // the wall breach is a story beat. It stops 3 m short of her and never damages her; the fight starts 4 s after it lands.
      start(arenas, elephant, 'elephant.charge', 60, arena.housed ? d : Math.max(0, d - 3), 1.75, { x: dx / d, z: dz / d });
      arena.openingAttack = elephant.infected!.specialAttack!.attackId;
      arena.nextAt = w.tick + 360;
      arena.graceAt = Math.max(arena.graceAt ?? 0, w.tick + 300);
      // L8-11 rest beat (high browser run: she reached the yard at 32 HP after the gorilla, the first swipe killed her 5.6 s in;
      // resting heals 2 HP/s, walking a third of that, and the real-input route enters the yard from the west, not along the
      // service lane): a hurt courier finds a field kit at her feet as the finale opens (collected through the pickup system).
      if (player.health.current > 0 && player.health.current < player.health.max * 0.7)
        w.systems.pickups!.spawn('medkit', { x: player.transform.x, z: player.transform.z });
    }
  }
  for (const e of live) arenaBoss(e)!.engaged = !(arena.id === 'monkey' && arenaBoss(e)!.slot === 6);
  // Capture the committed encounter so restore does not recapture a dirty rack.
  arenas.mission.checkpoint(`arena-${arena.id}`, def.entry);
  arenas.announce(`${def.name}: ${def.counter}`);
  arenas.signal(arena, 'engaged');
}

/** The armed fight: strays returned through the entry gate, the HP ledger, phase two and the clear. */
export function arenaFight(
  arenas: L8BossArenas,
  arena: L8ArenaState,
  w: L8BossArenas['w'],
  ctx: {
    def: (typeof l8BossArenas)[number];
    routeOpen: boolean;
    inZone: boolean;
    deep: boolean;
    entryGate: { x: number; z: number; halfX: number; halfZ: number } | undefined;
    followersInside: boolean;
  },
  healthy: (EntitySnapshot | undefined)[],
  live: EntitySnapshot[],
): void {
  const { def, entryGate } = ctx;
  const stage = l8Route.find(r => r.id === arena.id)!;
  // Any authored animals that have not yet turned still belong to the
  // fixed encounter; make them hostile rather than opening around them.
  for (const e of healthy) w.systems.npcs!.civilians.outbreak!.infect(e!, arena.carrier || 1);
  // PO 2026-12-16 ("the gorilla was following me out, which changes the gameplay a lot, so I like that much better ... But now
  // the gorilla jumps back to his house"): an animal may chase her out of its enclosure through the open gate. Only one that
  // has lost her (beyond its fence, or across its entry gate, with her more than `arenaChaseM` away) for 2 s walks back
  // home on a path (`homeward`, controlFight); nothing is relocated. (Not the monkeys: their leader waits in its house west
  // of the primate gate until phase 2; not the birds, which fly home after each dive.)
  if (arena.armed && entryGate && arena.id !== 'monkey' && arena.id !== 'flamingo')
    for (const e of live) {
      const across =
        entryGate.halfX < entryGate.halfZ
          ? Math.sign(e.transform.x - entryGate.x) !== Math.sign(def.centre.x - entryGate.x)
          : Math.sign(e.transform.z - entryGate.z) !== Math.sign(def.centre.z - entryGate.z);
      const beyondFence = !inRect(e.transform, {
        x0: stage.zone.x0 - 1.5,
        z0: stage.zone.z0 - 1.5,
        x1: stage.zone.x1 + 1.5,
        z1: stage.zone.z1 + 1.5,
      });
      const lost = dist(e.transform, w.entities.get(1)!.transform) > arenaChaseM;
      if (!((across || beyondFence) && lost)) {
        arenas.runtime.strays.delete(e.id);
        continue;
      }
      const since = arenas.runtime.strays.get(e.id) ?? w.tick;
      arenas.runtime.strays.set(e.id, since);
      if (w.tick - since < 120 || e.infected!.specialAttack || bossDetails(e).homeward) continue;
      const dx = def.centre.x - entryGate.x,
        dz = def.centre.z - entryGate.z,
        d = dHypot(dx, dz) || 1;
      editBossDetails(e).homeward = { x: entryGate.x + (dx / d) * 4, z: entryGate.z + (dz / d) * 4, at: w.tick };
      e.infected!.path.length = 0;
      e.infected!.goal = -1;
      arenas.runtime.strays.delete(e.id);
    }
  // PO 2026-12-16 ("only two zombies came ... I can just shoot it for two minutes until it's dying"): while the bull lives its
  // trumpeting calls steady small waves (5 runners every 10 s from the two nearest broken gates in turn, 20 at most: 30 left runners biting the group after the fight) on top
  // of the trumpet move's own call, so she has to keep moving. Zombie stats and the bull's HP are unchanged.
  if (arena.id === 'elephant' && live.length) {
    arena.summonAt ??= arena.startedAt + elephantWave.firstS * 60;
    if (w.tick >= arena.summonAt && (arena.summoned ?? 0) < elephantWave.max) {
      const called = arenaWave(l8Of(arenas.mission)!, Math.min(elephantWave.size, elephantWave.max - (arena.summoned ?? 0)), arena.cycle);
      arena.summoned = (arena.summoned ?? 0) + called.length;
      // A wave the director could not fully admit (population cap, a spot in view) is topped up 2 s later.
      arena.summonAt = w.tick + (called.length < elephantWave.size ? 120 : elephantWave.everyS * 60);
      if (called.length) arenas.announce('The elephant trumpets — more infected are coming!');
    }
  }
  const pendingTurns = arena.ids.some(id => {
    const e = w.entities.get(id);
    return !!e?.infection || e?.civilian?.state === 'grabbed';
  });
  const total = arena.ids.reduce((hp, id) => {
    const e = w.entities.get(id);
    return hp + (e?.civilian && e.health.current > 0 ? def.hp : Math.max(0, e?.health.current ?? 0));
  }, 0);
  const halfDown =
    arena.ids.filter(id => {
      const e = w.entities.get(id);
      return e?.infected && e.health.current <= 0;
    }).length >= Math.ceil(def.count / 2);
  const secondPhase =
    arena.id === 'lion'
      ? halfDown
      : arena.id === 'elephant'
        ? total <= def.hp / 2
        : ['flamingo', 'zebra', 'monkey'].includes(arena.id)
          ? halfDown
          : total <= (def.hp * def.count) / 2;
  if (arena.phase === 1 && secondPhase) {
    arena.phase = 2;
    if (arena.id === 'monkey') arenas.announce('The leader is coming out — clear the whole pack!');
    if (arena.id === 'elephant') arenas.announce('The elephant is enraged — faster charges!');
    if (arena.id !== 'elephant') arena.nextAt = Math.min(arena.nextAt, w.tick + 60);
    arenas.signal(arena, 'phase-2');
  }
  if (!pendingTurns && arena.ids.every(id => (w.entities.get(id)?.health.current ?? 0) <= 0)) {
    arena.phase = 3;
    arena.endedAt = w.tick;
    const carrier = w.entities.get(arena.carrier);
    if (carrier?.infected) clearCarrierTarget(carrier);
    arena.carrier = 0;
    for (const e of live) {
      w.systems.infected!.cancelSpecial(e.id);
      arenaBoss(e)!.engaged = false;
      e.infected!.state = 'scatter';
      setBossScattered(e, true);
    }
    arenas.signal(arena, 'cleared');
    cleared(arenas, arena);
  }
}

/** The exit (and the next entry) open at once; the restore point sits in the exit gate and a keeper line names the way on. */
export function cleared(arenas: L8BossArenas, arena: L8ArenaState): void {
  arenas.updateGates();
  for (const follower of l8Of(arenas.mission)!.followers()) {
    if (follower.civilian?.survivor) delete follower.civilian.survivor.arenaWait;
    const ally = follower.civilian?.ally;
    if (ally?.arenaWait) {
      delete ally.arenaWait;
      ally.post = null;
      ally.run = null;
      ally.hold = false;
    }
  }
  const stage = l8Route.find(r => r.id === arena.id)!;
  if (!stage.exit) return;
  arenas.mission.checkpoint(`cleared-${arena.id}`, { x: stage.exit.x, z: stage.exit.z });
  const next = l8Route[l8Route.findIndex(r => r.id === arena.id) + 1];
  if (next) arenas.mission.radio(next.clearedLine);
}
