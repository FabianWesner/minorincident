import type { EntitySnapshot } from '../world/types';

function young(name?: string) {
  return !!name && /(^|[./])(mia|trial-woman)([./]|$)/i.test(name);
}

/** Some cast models must keep child protection even when spawned in an adult slot. */
export function vulnerable(e: EntitySnapshot): boolean {
  const c = e.civilian;
  return !!e.escort?.child || (!!c && (!c.adult || young(c.model) || young(c.variant) || young(e.appearance?.asset) || young(e.archetype)));
}
