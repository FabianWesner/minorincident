import { derivePopulationPolicy } from '../../sim/level/worldFlags';
import { l9Of } from './access';
import { l9Groups, l9Encounters, l9Population, l9SetPieceTuning } from './data';
import type { SimWorld } from '../../sim/root/SimWorld';
import { dHypot, dCos, dSin, dAtan2 } from '../../core/deterministicMath';
import { findClear } from '../../core/findClear';

/** L9 admissions may move an authored spawn point up to 4 m (rings of 12 rays every 0.5 m): the first point `accept` takes. */
export const l9SpawnSpot = (at: { x: number; z: number }, accept: (p: { x: number; z: number }) => boolean) =>
  findClear(at, { from: 0, to: 4, step: 0.5, rays: 12 }, accept);

/** The archetypes of the authored route groups, repeated over their members. */
export const l9RouteMix: Record<string, readonly string[]> = {
  road: ['infected.runner', 'infected.sprinter', 'infected.brute', 'infected.dog', 'infected.armored', 'infected.screamer'],
  countryside: [
    'infected.runner',
    'infected.dog',
    'infected.screamer',
    'infected.firefighter',
    'infected.sprinter',
    'infected.bloated',
  ],
  'dry-shortcut': [
    'infected.runner',
    'infected.zebra',
    'infected.dog',
    'infected.sprinter',
    'infected.elephant',
    'infected.runner',
    'infected.zebra',
    'infected.dog',
  ],
};
/** Two rows of three: one quiet-interval patrol. */
export const l9PatrolTypes = ['infected.runner', 'infected.sprinter', 'infected.dog', 'infected.screamer', 'infected.brute', 'infected.runner'];

export interface L9EncounterState {
  spawned: string[];
  ids: Record<string, number[]>;
  patrol?: { nextAt: number; serial: number };
}
export const emptyEncounters = (): L9EncounterState => ({ spawned: [], ids: {} });

/** The engine is an audible moving destination even while the driver is hidden
 * inside the cab. Ordinary human targeting deliberately excludes seated people. */
export function pursueCrossingVehicle(w: SimWorld, id: number): void {
  const e = w.entities.get(id),
    car = w.systems.vehicles?.active == null ? undefined : w.entities.get(w.systems.vehicles.active);
  if (!e?.infected || !car || e.hidden || e.attachedTo !== undefined || e.health.current <= 0) return;
  if (!w.entities.get(1)?.hidden) {
    if (e.infected.scripted) w.systems.infected!.pursueTarget(id, 1);
    return;
  }
  e.infected.scripted = { x: car.transform.x, z: car.transform.z };
  e.infected.state = 'chase';
  e.infected.heardTargetId = 0;
}

/**
 * L9-E1: every authored group is created once, the first time its 100 m chunk becomes resident, using the existing
 * infected director pool/cap and the chunk residency for sleep/wake (ids, HP, corpses and timers survive revisits).
 * The state lives in the L9 mission snapshot, so checkpoints and saves neither respawn nor drop a group.
 */
export function updateEncounters(w: SimWorld, state: L9EncounterState): void {
  const ai = w.systems.infected,
    chunks = w.systems.chunks;
  if (!ai || !chunks || w.tick % 10 !== 0) return;
  // Every prescribed route retains its six/eight-member groups on both
  // tiers. The generic 15/7 town cap silently discarded later resident groups.
  const authored = l9Groups.reduce((n, g) => n + g.runners + g.alphas, 0);
  l9Of(w.systems.missions)!.populationCap = authored * l9Population.authoredGroupCapMultiplier;
  derivePopulationPolicy(w);
  for (const ids of Object.values(state.ids)) for (const id of ids) pursueCrossingVehicle(w, id);
  spawnRouteGroups(w, state, ai, chunks);
  spawnPatrol(w, state, ai, chunks);
}

/** The authored route groups, once each, admitted outside the driving view when their chunk becomes resident. */
function spawnRouteGroups(
  w: SimWorld,
  state: L9EncounterState,
  ai: NonNullable<SimWorld['systems']['infected']>,
  chunks: NonNullable<SimWorld['systems']['chunks']>,
): void {
  for (const g of l9Groups) {
    if (!chunks.resident(g.at[0], g.at[1])) continue;
    const ids = (state.ids[g.id] ??= []);
    if (state.spawned.includes(g.id)) {
      if (ids.length === g.runners + g.alphas) continue;
      // Repair checkpoints written by the earlier partial-admission bug.
      state.spawned = state.spawned.filter(id => id !== g.id);
    }
    const car = w.systems.vehicles?.active == null ? undefined : w.entities.get(w.systems.vehicles.active);
    // Chunks load before they enter the camera. Admit a group while it is still
    // outside the zoomed-out driving view so its first visible pose is already
    // moving toward the engine noise instead of standing in a formation.
    if (!car || dHypot(g.at[0] - car.transform.x, g.at[1] - car.transform.z) < 105) continue;
    const place = (archetype: string, x: number, z: number): boolean => {
      // Admission can move a capsule up to four metres to clear a body;
      // leave that margin outside the binding 100 m arrival distance.
      const at = l9SpawnSpot(
        { x, z },
        q =>
          dHypot(q.x - car.transform.x, q.z - car.transform.z) >= 105 &&
          ai.director.safe(archetype, q) &&
          ai.population.admits(1, 'reserved'),
      );
      if (!at) return false;
      const id = ai.spawn(archetype, at, { state: 'chase', yaw: dAtan2(car.transform.z - at.z, car.transform.x - at.x) });
      ai.pursueTarget(id, 1);
      pursueCrossingVehicle(w, id);
      ids.push(id);
      return true;
    };
    const cols = l9Encounters.columns,
      rows = Math.ceil(g.runners / cols);
    const mix = l9RouteMix[g.route] ?? l9RouteMix.road;
    const members = [
      ...Array.from({ length: g.alphas }, (_, a) => ({ archetype: 'infected.alpha', x: g.at[0], z: g.at[1] + (a ? 3 : -3) })),
      ...Array.from({ length: g.runners }, (_, i) => ({
        archetype: mix[i % mix.length],
        x: g.at[0] + ((i % cols) - (cols - 1) / 2) * l9Encounters.spacing,
        z: g.at[1] + (Math.floor(i / cols) - (rows - 1) / 2) * l9Encounters.spacing,
      })),
    ];
    // A cap or blocked cell defers the remaining members; it cannot mark an
    // empty/partial group complete forever. Existing ids remain checkpointed.
    for (let i = ids.length; i < members.length; i++) {
      const p = members[i];
      if (!place(p.archetype, p.x, p.z)) break;
    }
    if (ids.length === members.length) state.spawned.push(g.id);
  }
}

/** Small patrol packs fill quiet driving intervals ahead of the car, with the same pool, cap and offscreen admission. */
function spawnPatrol(
  w: SimWorld,
  state: L9EncounterState,
  ai: NonNullable<SimWorld['systems']['infected']>,
  chunks: NonNullable<SimWorld['systems']['chunks']>,
): void {
  // Free driving can miss all three fixed route traces, and a slow reversal
  // can outlast the once-only roadside groups. Small patrols fill quiet
  // driving intervals using the same pool, cap and offscreen placement
  // predicate. Authored risk groups/detours keep their identities.
  const patrol = (state.patrol ??= { nextAt: w.tick + 300, serial: 0 });
  // Two staggered rows read as a pack entering the headlights, with room to
  // steer around either side. Reuse the same safe offscreen admission/cap.
  const patrolSize = l9PatrolTypes.length;
  if (w.tick < patrol.nextAt || !ai.population.admitsGroup(patrolSize, 'reserved')) return;
  const player = w.entities.get(1)!,
    active = w.systems.vehicles?.active;
  const car = active == null ? undefined : w.entities.get(active);
  if (!car?.vehicle) return;
  if (
    ai.active.some(
      e =>
        e.health.current > 0 &&
        !e.hidden &&
        !e.infected?.hidden &&
        dHypot(e.transform.x - player.transform.x, e.transform.z - player.transform.z) < 40 &&
        ai.director.inFrame(e.transform),
    )
  )
    return;
  const heading = -car.transform.yaw + (car.vehicle.forwardSpeed < -0.5 ? Math.PI : 0);
  for (const distance of [110, 120, 135])
    for (const offset of [0, 0.25, -0.25, 0.6, -0.6, 1, -1]) {
      const centre = {
        x: car.transform.x + dCos(heading + offset) * distance,
        z: car.transform.z + dSin(heading + offset) * distance,
      };
      const side = heading + offset + Math.PI / 2;
      const group = [0, 1].flatMap(row =>
        [-1, 0, 1].map(slot => ({
          x: centre.x + dCos(side) * slot * 1.4 + dCos(heading + offset) * row * 2.2,
          z: centre.z + dSin(side) * slot * 1.4 + dSin(heading + offset) * row * 2.2,
        })),
      );
      if (
        group.some(
          (at, index) =>
            dHypot(at.x - car.transform.x, at.z - car.transform.z) < 105 ||
            !chunks.resident(at.x, at.z) ||
            !ai.director.safe(l9PatrolTypes[index], at),
        )
      )
        continue;
      const ids = group.map((at, index) => ai.spawn(l9PatrolTypes[index], at, { state: 'chase' }));
      for (const id of ids) {
        ai.pursueTarget(id, 1);
        pursueCrossingVehicle(w, id);
      }
      state.ids[`crossing-patrol-${patrol.serial++}`] = ids;
      patrol.nextAt = w.tick + l9SetPieceTuning.patrolTicks;
      return;
    }
}
