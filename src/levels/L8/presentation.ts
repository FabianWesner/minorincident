/** Level 8 presentation: the zoo escape shot, the exit gate opening and the canopy thinning over the boss arenas. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l8BossArenas, l8Route, l8FlamingoLanding } from './data/bosses';
import type { Mission } from '../../sim/missions/Mission';
import type { SimWorld } from '../../sim/world/SimWorld';
import { l8Of } from './access';
import { dHypot } from '../../core/deterministicMath';

/** Beat 1: the courier has arrived at the plaza and the calm runs until the (hidden) tunnel breach; "0 m" told the
 * player nothing. Only once Nadia's tour has ended: her route crosses the plaza ring on the way to the lion. */
function sanctuaryResting(mission: Mission): boolean {
  if (
    mission.def.id !== 'L8' ||
    mission.state.steps.sanctuary?.status !== 'active' ||
    mission.state.states.breached ||
    !l8Of(mission)?.state.guideDone
  )
    return false;
  const plaza = mission.def.anchors['central-plaza'],
    p = mission.world.entities.get(1)?.transform;
  return !!plaza && !!p && dHypot(p.x - plaza.x, p.z - plaza.z) <= (plaza.radius ?? 6);
}

const soldierSpeakers = new WeakMap<SimWorld, { line: string; until: number; at: number; id: number }>();
const keeperLines = [
  'L8.nadia-path',
  'L8.nadia-lion',
  'L8.nadia-elephant',
  'L8.nadia-elephant-pass',
  'L8.nadia-flamingo-pass',
  'L8.nadia-zebra-pass',
  'L8.nadia-gorilla-pass',
  'L8.nadia-safe',
  'L8.nadia-gate-breach',
];

/** Choose one living guard for a generic soldier line and retain that identity for its duration. */
function zooSoldier(world: SimWorld, line: string, until: number): number {
  const previous = soldierSpeakers.get(world);
  if (previous?.line === line && previous.until === until && world.tick >= previous.at) return previous.id;
  const zoo = l8Of(world.missions)?.state,
    player = world.entities.get(1)?.transform;
  const guards =
    zoo && player
      ? [...zoo.guards, zoo.reyesId, zoo.haleId]
          .flatMap(id => {
            const actor = world.entities.get(id);
            return actor?.civilian && !actor.hidden && actor.health.current > 0 && !actor.infection && !actor.infected
              ? [{ id, distance: dHypot(actor.transform.x - player.x, actor.transform.z - player.z) }]
              : [];
          })
          .sort((a, b) => a.distance - b.distance || a.id - b.id)
      : [];
  const id = guards[0]?.id ?? 0;
  soldierSpeakers.set(world, { line, until, at: world.tick, id });
  return id;
}

export const levelEightPresentation: LevelPresentation = {
  // Hale gives the keys while injured; keep that authored pose and location.
  speakerHoldsStoryClip: (world, e) =>
    world.missions?.state.subtitle?.id === 'L8.hale-dying' && e.civilian?.story?.clip === 'npc-give' && e.health.current > 0,
  /** The broadcast is a radio line. */
  caption: (_world, id, text) => (id === 'L8.broadcast' ? `Radio: ${text}` : undefined),
  view: {
    /** Player-facing labels of the retry checkpoints (after "Retry from"). */
    checkpointNames: {
      start: 'the zoo entrance',
      sanctuary: 'the sanctuary',
      breach: 'the breached sanctuary',
      'escape-route': 'the escape route',
    },
    decayReferences: true,
    hidesTrackerWithoutObjective: true,
    announcesStepText: true,
    hidesHomePin: true,
    cooperativeLoad: true,
    soloPreRender: true,
    flockLanding: l8FlamingoLanding,
    crowd: {
      castOnly: true,
      futureAlphas: true,
      // Story actors entering after Begin register their models behind the loading card with the sanctuary animals.
      castRoles: () => ['infected.dog', 'inf.dog-k9', 'inf.mega-alpha'],
      k9Vest: true,
      zooAnimals: true,
      // The brief wall shot cannot wait for first-visibility streaming.
      loadingBatches: [
        ['inf.mega-alpha', 'lod0'],
        ['infected.dog', 'lod1'],
      ],
      yieldingBakes: true,
      sharedAlphaSurface: 'intermediate',
      warmCorpsePages: true,
      loadingModels: ['npc.national-guard'],
    },
    // The animal tells layer the movement warning with the species voice: the warning bank loads with the level.
    audio: { levelBanks: ['telegraph'] },
  },
  calmBed: world =>
    world.missions?.state.id === 'L8' && !world.missions.state.states.breached ? { cue: 'bed.zoo-animals', gain: 0.65 } : undefined,
  cameraPose: world => l8Of(world.missions)?.cameraPose() ?? null,
  canopyThinning: (world, at) => {
    if (world.scenario !== 'L8') return undefined;
    const arena = l8BossArenas.find(a => dHypot(at.x - a.centre.x, at.z - a.centre.z) < a.radius + 2);
    return arena ? { x: arena.centre.x, z: arena.centre.z, radius: arena.radius } : undefined;
  },
  // The breached east perimeter gate (L8 only) and the escape gate once the chase starts.
  zooExit: world => {
    const departure = l8Of(world.missions)?.state;
    const escapeOpen = departure?.departureFrom ? Math.min(1, (world.tick - departure.chaseAt) / 90) : 0;
    if (world.scenario === 'L8') {
      const gateBreakAt = departure?.perimeterGateBreaks?.[3];
      const breachOpen = gateBreakAt === null || gateBreakAt === undefined ? 0 : Math.max(0, Math.min(1, (world.tick - gateBreakAt) / 90));
      return Math.max(breachOpen, escapeOpen);
    }
    return departure ? escapeOpen : undefined;
  },
  objectiveResting: mission => sanctuaryResting(mission),
  objectiveText: (mission, fallback) => {
    if (mission.def.id !== 'L8') return undefined;
    const w = mission.world,
      s = mission.state;
    const zoo = l8Of(mission)!,
      seated = w.vehicles!.active === zoo.state.carId;
    // One stable message for the whole hold (it used to flip with the nearest-infected distance every 5-7 s).
    if (zoo.protecting()) return 'Protect the group!';
    if (sanctuaryResting(mission)) return 'Rest at the plaza with the group';
    if (zoo.state.departureFrom) return 'Something is following you.';
    // Short verb line during arena fights; the flamingo Phase 2 keeps its remaining-flock count.
    const arena = zoo.bosses.statusText();
    if (arena) {
      const left = / (\d+ left)$/.exec(arena);
      return left ? `${fallback} · ${left[1]}` : fallback;
    }
    if (!seated && zoo.boarding() && !zoo.canBoardDriver()) {
      const ids = zoo.passengers(),
        car = w.vehicles!.cars.get(zoo.state.carId)!.entity.vehicle!;
      const aboard = ids.filter(id => car.passengers?.some(p => p.id === id && p.phase === 'seated')).length;
      return `Cover the survivors while they board · ${aboard}/${ids.length} aboard`;
    }
    if (s.steps.depart?.status === 'active') {
      const ids = zoo.passengers(),
        car = w.vehicles!.cars.get(zoo.state.carId)!.entity.vehicle!;
      const aboard = ids.filter(id => car.passengers?.some(p => p.id === id && p.phase === 'seated')).length;
      return `Cover the survivors while they board · ${aboard}/${ids.length} aboard`;
    }
    return undefined;
  },
  failureText: (mission, failure) =>
    mission.def.id === 'L8' && failure === 'target-destroyed' ? 'The armored vehicle was destroyed' : undefined,
  // The APC during the escape (once the vehicle yard is open, or while departing), so its armour shows before boarding.
  escapeVehicle: world => {
    const mission = world.missions;
    const yardOpen = (l8Of(mission)?.state.arenas ?? []).every(a => a.id === 'elephant' || a.phase === 3);
    const escape =
      mission?.def.id === 'L8' &&
      ((mission.state.steps.escape?.status === 'active' && yardOpen) || mission.state.steps.depart?.status === 'active');
    const carId = escape ? l8Of(mission!)?.state.carId : undefined;
    return carId ? world.entities.get(carId) : undefined;
  },
  arenaZone: world => {
    const mission = world.missions;
    const active = mission?.def.id === 'L8' ? l8Of(mission)?.state.arenas.find(a => a.phase > 0 && a.phase < 3) : undefined;
    const arena = active && l8BossArenas.find(a => a.id === active.id);
    return arena ? l8Route.find(stage => stage.id === arena.id)!.zone : undefined;
  },
  threatPinsInArena: world => world.missions?.def.id === 'L8',
  // The objective line already shows the exact aboard count. The remaining passengers are escorted by the boarding AI,
  // so a nearest-person "Find" cue would send the player away from the APC while they queue there.
  survivorPanel: world => {
    const mission = world.missions;
    return mission?.def.id === 'L8' && (mission.state.steps.depart?.status === 'active' || l8Of(mission)!.boarding())
      ? { kind: 'none', clear: true }
      : undefined;
  },
  speakingNpc: (world, id) => {
    const mission = world.missions,
      subtitle = mission?.state.subtitle;
    if (world.scenario !== 'L8' || !subtitle) return false;
    const zoo = l8Of(mission)?.state;
    if (subtitle.id === 'L8.gate-soldier' || (subtitle.id.startsWith('L8.route-') && subtitle.id.endsWith('.soldier')))
      return zooSoldier(world, subtitle.id, subtitle.until) === id;
    if (keeperLines.includes(subtitle.id)) return zoo?.keeperId === id;
    if (subtitle.id === 'L8.hale-greeting' || subtitle.id === 'L8.hale-breach' || subtitle.id === 'L8.hale-dying')
      return zoo?.haleId === id;
    if (subtitle.id.startsWith('L8.route-') && !subtitle.id.endsWith('.soldier')) return zoo?.keeperId === id;
    return false;
  },
  // The gate guard is staged while the opening briefing is visible.
  gateGuard: (world, id) => {
    const state = world.missions?.state;
    if (world.scenario !== 'L8' || !state) return false;
    if (state.phase === 'briefing') return zooSoldier(world, 'L8.gate-soldier', 0) === id;
    return state.subtitle?.id === 'L8.gate-soldier' && zooSoldier(world, state.subtitle.id, state.subtitle.until) === id;
  },
  missionVehicleId: world => l8Of(world.missions)?.state.carId,
  // The armored vehicle opens to the driver only once the passengers may board it.
  driverDoorOpen: (world, carId) => {
    const zoo = l8Of(world.missions);
    return zoo?.state.carId !== carId || !!zoo?.canBoardDriver();
  },
};
