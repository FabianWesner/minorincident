import type { EntitySnapshot } from '../../src/sim/world/types';
import type { SimWorld } from '../../src/sim/root/SimWorld';

/** From here on (m) somebody is a few dots, as in `SpawnDirector`. */
const farM = 80,
  stepM = 0.12;
export interface Arrival {
  tick: number;
  id: number;
  kind: string;
  x: number;
  z: number;
  /** Metres from her. */
  off: number;
  /** She could have seen it, had she looked there. */
  seen: boolean;
  infected: boolean;
  /** Metres in this tick, if he was there before: thrown or pushed aside, not come. */
  jumpM?: number;
}
interface Body {
  x: number;
  z: number;
  tall: number;
  floor: number;
  kind: string;
  infected: boolean;
}
/** Standing or lying: whoever falls stays there, and may get up again. */
const present = (e: EntitySnapshot) => !!(e.infected || e.civilian || e.companion) && !e.hidden && e.passengerOf === undefined;

/**
 * Called after every tick it notes who came into being (`come`) and who ceased to be (`gone`) since the tick before, and whether
 * that was in sight of her, whichever way she looks. Whoever turns on the spot, gets up again, comes through a door that opens, or
 * leaves a vehicle does not come into being. A retry sets everybody down anew, behind a dark screen.
 */
export function watchArrivals(): { come: Arrival[]; gone: Arrival[]; look(world: SimWorld): void } {
  const come: Arrival[] = [],
    gone: Arrival[] = [];
  let bodies = new Map<number, Body>(),
    riders = new Set<number>(),
    last = { tick: -1, x: 0, z: 0 };
  return {
    come,
    gone,
    look(world) {
      const { director } = world.systems.infected!,
        her = world.entities.get(1)!.transform,
        anew = last.tick < 0 || world.tick < last.tick || Math.hypot(her.x - last.x, her.z - last.z) > 3,
        now = new Map<number, Body>(),
        riding = new Set<number>();
      const note = (id: number, b: Body): Arrival => {
        const off = Math.hypot(b.x - her.x, b.z - her.z);
        return {
          tick: world.tick,
          id,
          kind: b.kind,
          x: b.x,
          z: b.z,
          off,
          seen: off < farM && !director.hiddenFromHer(b, b.tall, b.floor),
          infected: b.infected,
        };
      };
      for (const e of world.entities.iterate()) {
        if (e.id === 1) continue;
        if (e.passengerOf !== undefined) riding.add(e.id);
        if (!present(e)) continue;
        const { x, y, z } = e.transform,
          body = {
            x,
            z,
            tall: e.companion ? 0.6 : 1.9,
            floor: y - (e.companion ? 0.3 : 0.7),
            kind: e.archetype,
            infected: !!e.infected,
          };
        now.set(e.id, body);
        const before = bodies.get(e.id);
        // The dead are carried and thrown.
        if (before && (e.health?.current ?? 1) <= 0) continue;
        if (anew || riders.has(e.id) || e.emerging || (before && Math.hypot(x - before.x, z - before.z) < 2)) continue;
        come.push({ ...note(e.id, body), ...(before && { jumpM: Math.hypot(x - before.x, z - before.z) }) });
      }
      if (!anew)
        for (const [id, body] of bodies)
          if (!now.has(id) && !riding.has(id)) {
            const g = note(id, body);
            // He was taken away before she moved on in this tick, and after his own last step of up to `stepM`, perhaps round the corner.
            const then = { x: last.x, y: her.y, z: last.z };
            for (const [dx, dz] of [
              [0, 0],
              [stepM, 0],
              [-stepM, 0],
              [0, stepM],
              [0, -stepM],
            ] as const)
              g.seen &&= !director.hiddenFrom(then, { x: body.x + dx, z: body.z + dz }, body.tall, body.floor);
            gone.push(g);
          }
      bodies = now;
      riders = riding;
      last = { tick: world.tick, x: her.x, z: her.z };
    },
  };
}

/** Who of them she could have seen, in words. */
export const inSight = (list: readonly Arrival[]): string[] =>
  list
    .filter(a => a.seen)
    .map(a => `${a.kind} ${a.id} at ${a.x.toFixed(1)},${a.z.toFixed(1)}, ${a.off.toFixed(0)} m from her, ${(a.tick / 60).toFixed(1)} s`);
