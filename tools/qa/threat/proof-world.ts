import type { SimWorld } from '../../../src/sim/root/SimWorld';
/** Adapt old flat proof fixtures to the production world's system table. */
export function proofWorld<T extends object>(fixture: T): SimWorld {
  const world = fixture as Record<string, unknown>;
  const systems = (world.systems ??= {}) as Record<string, unknown>;
  for (const name of ['missions', 'infected', 'combat', 'vehicles', 'npcs', 'chunks', 'megaPursuit', 'progression', 'player']) {
    if (Object.hasOwn(world, name)) systems[name] = world[name];
    Object.defineProperty(world, name, {
      get: () => systems[name],
      set: value => {
        systems[name] = value;
      },
      configurable: true,
    });
  }
  return fixture as unknown as SimWorld;
}
