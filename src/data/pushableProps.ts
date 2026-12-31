import records from './physicsAssets';
import type { Aabb } from '../content/districts/types';
/** Authored GLB ss_physics, baked by tools/assets/physics-metadata.ts during layout builds.
 * No renderer or asynchronous asset load participates in deterministic simulation. */
export interface PhysicsAsset {
  class: 'light' | 'medium' | 'heavy' | 'fixed';
  mass: number;
  friction?: number;
  restitution?: number;
  centerOfMass?: number[];
  pushable?: boolean;
  kickable?: boolean;
  barricadeValue?: number;
  barricadeHP?: number;
  breakable?: { hp: number; debrisSet?: string };
  flammable?: boolean;
  burnTime?: number;
  explosive?: unknown;
  sounds?: string;
  reset?: 'remove' | 'spawn';
  boxes: Aabb[];
  source: string;
  hash: string;
}

export const physicsAssets = records as unknown as Readonly<Record<string, PhysicsAsset>>;
/** Heavy furniture, barricades and machinery block the courier and AI but are not player-pushable.
 * They keep their physics hulls for vehicle impacts, crashes and scenes, while the PropSystem treats
 * them as heavy so walking into them never slides them and infected cannot shove or throw them. */
export const heavyObjects: ReadonlySet<string> = new Set([
  'decay.furniture-barricade',
  'prop.armory-table',
  'prop.barricade',
  'prop.bench',
  'prop.crowd-fence',
  'prop.cure-drum-stack',
  'prop.cure-generator',
  'prop.dumpster',
  'prop.jukebox',
  'prop.light-tower',
  'prop.light-tower-trailer',
  'prop.plank-stack',
  'prop.porta-potty',
  'prop.sofa',
]);
/** Vehicle impacts move freestanding props, including parked/wrecked vehicles and heavy furniture whose old
 * pushable flag only allowed on-foot pushing. Authored fixed fixtures and concrete barrier walls remain part of
 * the static world. Driven vehicles are spawned separately by Vehicles, never from this table. */
export const pushableProps: Readonly<Record<string, PhysicsAsset>> = Object.fromEntries(
  Object.entries(physicsAssets)
    .filter(
      ([id, p]) =>
        (id.startsWith('prop.') ||
          id.startsWith('haz.') ||
          id.startsWith('veh.') ||
          (id.startsWith('decay.') && p.pushable === true)) &&
        id !== 'prop.jersey-barrier' &&
        p.class !== 'fixed' &&
        p.mass > 0 &&
        p.boxes.length,
    )
    .map(([id, p]) => [id, heavyObjects.has(id) ? { ...p, class: 'heavy', pushable: false } : p]),
);

/** Vehicles and heavy objects without an authored breaking point. Nothing would be left of them at 0 HP: a car beaten or shot
 * often enough vanished whole, without a wreck. Hits leave their marks on them, and they stay where they stand. */
const lastingProps: ReadonlySet<string> = new Set(
  Object.entries(pushableProps)
    .filter(([id, p]) => (id.startsWith('veh.') || p.class === 'heavy') && !p.breakable && p.barricadeHP === undefined)
    .map(([id]) => id),
);
/** True for what no hit wears down as a whole: placements whose parts take the damage (`environmentObject`) and lasting props. */
export const outlastsHits = (e: { kind: string; archetype: string; environmentObject?: string }): boolean =>
  !!e.environmentObject || (e.kind === 'physics-prop' && lastingProps.has(e.archetype));
