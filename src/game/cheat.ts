import type { SimWorld } from '../sim/root/SimWorld';

/**
 * PO 2026-12-19: `?cheat=1` (or `cheat=true`) keeps the courier at full health in every level. It turns the world's god flag on
 * every frame (a level load resets it) and tops her health back up if any path still lowered it.
 */
export function installCheat(params: URLSearchParams, world: SimWorld): void {
  if (!['1', 'true'].includes(params.get('cheat') ?? '')) return;
  const keep = () => {
    world.debug.god = true;
    const me = world.entities.get(1);
    if (me?.health && me.health.current > 0 && me.health.current < me.health.max) me.health.current = me.health.max;
    requestAnimationFrame(keep);
  };
  keep();
}
