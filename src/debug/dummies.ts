/**
 * Fixture dummies: a combat target (infected, escort, civilian decoy, noise source) placed directly into a loaded
 * scenario with combat, for the QA test API, debug scenarios and engine tests. Never used by a level.
 */
import { infectedTraits } from '../data/infected';
import type { SimWorld } from '../sim/root/SimWorld';

/** Spawns a fixture dummy at `pos` and returns its entity id; needs a scenario with combat. */
export function spawnDummy(
  world: SimWorld,
  archetype: string,
  pos: { x: number; z: number },
  opts: {
    hp?: number;
    armor?: number;
    yaw?: number;
    shield?: boolean;
    faction?: string;
    radius?: number;
    reactive?: boolean;
    ramDamage?: number;
  } = {},
): number {
  if (!world.systems.combat) throw new Error('Load combat-arena before spawning dummies');
  const hp = opts.hp ?? 100,
    armor = opts.armor ?? 0,
    yaw = opts.yaw ?? 0,
    radius = opts.radius ?? 0.4;
  if (![pos.x, pos.z, hp, armor, yaw, radius].every(Number.isFinite) || hp <= 0 || armor < 0 || armor > 1 || radius <= 0)
    throw new RangeError('Invalid dummy');
  const entity = world.entities.create({
    kind: opts.faction === 'escort' ? 'escort' : 'infected',
    archetype,
    transform: { ...pos, y: 0.7, yaw },
    health: { current: hp, max: hp },
    faction: opts.faction ?? 'infected',
    combat: {
      radius,
      armor,
      shield: opts.shield ?? !!infectedTraits(archetype)?.riotShield,
      staggerUntil: 0,
      attacking: false,
      damageMultiplier: 1,
      statuses: [],
    },
  });
  if (opts.ramDamage !== undefined) entity.ramDamage = opts.ramDamage;
  if (opts.reactive && entity.faction === 'infected') entity.hearing = { mode: 'idle', target: { x: pos.x, z: pos.z }, lureUntil: 0 };
  world.spatial.set(entity.id, pos.x, pos.z);
  world.events.emit({ type: 'entity.spawned', tick: world.tick, id: entity.id });
  return entity.id;
}
