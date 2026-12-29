/** The zoo owns its companion's outside-arena lookout and its position beside the escorted group. Shared companion
 * controllers perform the waiting pose and route movement at the corresponding tick observations. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { actorRadius } from '../../sim/world/SolidRegistry';
import { inRect, l8EncounterGates, l8Route } from './data/bosses';
import { l8Of } from './access';
import { dHypot } from '../../core/deterministicMath';
/** From inside a pen the corgi's outside lookout must be a short walk: path length <= detourFactor x direct + detourSlackM. */
export const l8CompanionLookout = { detourFactor: 2, detourSlackM: 8 } as const;
export function lookoutWalkOk(pathM: number, directM: number): boolean {
  return pathM <= l8CompanionLookout.detourFactor * directM + l8CompanionLookout.detourSlackM;
}
/** The last lookout per companion controller: reused for 30 ticks while the courier stays within 1.5 m. Restore-safe: an
 *  entry from before a checkpoint restore (another restore epoch) or from a later tick is never reused. */
const lookoutCache = new WeakMap<object, { id: string; x: number; z: number; at: { x: number; z: number }; tick: number; epoch: number }>();

/** Match the survivor group's authored outside-cage slot while the zoo seals each animal arena (the companion's lookout). */
function arenaLookout(world: SimWorld, player: EntitySnapshot, dog: EntitySnapshot): { x: number; z: number } | null {
  const zoo = l8Of(world.systems.missions);
  if (!zoo) return null;
  const state = zoo.state,
    active = state.arenas.find(arena => arena.phase === 1 || arena.phase === 2);
  const next = active ?? state.arenas.find(arena => arena.phase !== 3);
  const index = next ? state.arenas.indexOf(next) : -1;
  const routeOpen = index === 0 ? !!state.sealedAt : index > 0 && state.arenas[index - 1].phase === 3;
  const stage = next && l8Route.find(route => route.id === next.id);
  const gate = stage?.entry ?? (next?.id === 'elephant' ? l8EncounterGates.elephantEntry : undefined);
  if (
    !stage ||
    !gate ||
    !routeOpen ||
    !(active || inRect(player.transform, stage.zone) || dHypot(player.transform.x - gate.x, player.transform.z - gate.z) <= 12)
  )
    return null;
  if (!active) {
    const outwardX = gate.x - (stage.zone.x0 + stage.zone.x1) / 2;
    const outwardZ = gate.z - (stage.zone.z0 + stage.zone.z1) / 2;
    const length = dHypot(outwardX, outwardZ) || 1,
      nx = outwardX / length,
      nz = outwardZ / length;
    return { x: gate.x + nx * 2.8, z: gate.z + nz * 2.8 };
  }
  const owner = world.systems.npcs!.companion,
    cached = lookoutCache.get(owner);
  if (
    cached?.id === stage.id &&
    cached.epoch === world.entities.restoreEpoch &&
    world.tick >= cached.tick &&
    world.tick - cached.tick < 30 &&
    dHypot(player.transform.x - cached.x, player.transform.z - cached.z) < 1.5
  )
    return cached.at;
  // Wait beside the entry. Sample the outside rim so scenery and closed
  // gates can be rejected by the normal collision and navigation checks.
  const bounds = stage.zone,
    margin = 1.15,
    candidates: { x: number; z: number; cell: number }[] = [];
  const add = (x: number, z: number) => {
    const at = { x, z },
      nav = world.systems.infected!.nav,
      radius = actorRadius(dog),
      cell = nav.nearestCell(x, z, radius);
    if (cell < 0 || !nav.clear(x, z, radius) || !world.solids.clear({ ...at, y: dog.transform.y }, radius, dog.id, false, 0)) return;
    candidates.push({ ...at, cell });
  };
  for (let x = bounds.x0; x <= bounds.x1; x += 2) {
    add(x, bounds.z0 - margin);
    add(x, bounds.z1 + margin);
  }
  for (let z = bounds.z0; z <= bounds.z1; z += 2) {
    add(bounds.x0 - margin, z);
    add(bounds.x1 + margin, z);
  }
  const nav = world.systems.infected!.nav,
    from = nav.nearestCell(dog.transform.x, dog.transform.z, actorRadius(dog)),
    path: number[] = [];
  candidates.sort((a, b) => dHypot(a.x - gate.x, a.z - gate.z) - dHypot(b.x - gate.x, b.z - gate.z));
  // A checkpoint restore snaps the corgi beside the courier inside the shut pen. The rim outside is then only reachable by
  // a detour round the zoo: the corgi ran 100 m off and stayed lost there until boarding (g-l8-globals seed 1, elephant
  // retries). Inside the pen its lookout must be a short walk; confined with her, it waits where it was put.
  const inside = inRect(dog.transform, stage.zone);
  const usable = (candidate: { x: number; z: number; cell: number }) =>
    from >= 0 &&
    nav.path(from, candidate.cell, path, 16000) &&
    (!inside || lookoutWalkOk(path.length * nav.cellSize, dHypot(candidate.x - dog.transform.x, candidate.z - dog.transform.z)));
  const reachable = candidates.slice(0, 12).find(usable);
  const dx = gate.x - (bounds.x0 + bounds.x1) / 2,
    dz = gate.z - (bounds.z0 + bounds.z1) / 2;
  const length = dHypot(dx, dz) || 1;
  const at =
    reachable ?? (inside ? { x: dog.transform.x, z: dog.transform.z } : { x: gate.x + (dx / length) * 2.8, z: gate.z + (dz / length) * 2.8 });
  lookoutCache.set(owner, {
    id: stage.id,
    x: player.transform.x,
    z: player.transform.z,
    at,
    tick: world.tick,
    epoch: world.entities.restoreEpoch,
  });
  return at;
}

export function installCompanionGuide(world: SimWorld): void {
  const companion = world.systems.npcs!.companion;
  companion.events.on('companion.lookout', event => {
    const dog = world.entities.get(event.actorId),
      player = world.entities.get(1);
    if (!dog?.companion || !player) return;
    const at = arenaLookout(world, player, dog);
    if (at) companion.waitAt(dog.id, at);
  });
  companion.events.on('companion.follow', event => {
    companion.directFollow(event.actorId, { shoulder: l8Of(world.systems.missions)?.escortShoulder() ?? null });
  });
}
