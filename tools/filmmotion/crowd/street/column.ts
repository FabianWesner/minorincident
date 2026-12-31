import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { One } from './moves';
import type { Rest } from '../../core/repose';

export function pace(id: number, wits: number) {
  return 0.94 + 0.12 * ((id * 0.618034) % 1) + 0.05 * (wits - 0.5);
}

/** A short loss of balance and a quick recovery, never a knockdown. */
export function falter(id: number, tick: number) {
  if (id % 4 !== 1) return 0;
  const age = (tick + id * 151) % 533;
  return age < 32 ? 0.48 * Math.sin(Math.PI * age / 32) ** 2 : 0;
}

export function column(world: SimWorld, drawn: ReadonlyMap<number, One>, o: One, r: Rest) {
  const { e, mood } = o, c = e.civilian, group = c?.survivor;
  if (!mood || !group || group.leader !== 1 || group.mode !== 'follow' || !c.adult || c.ally || r.place || r.seat || r.thing !== undefined || o.armed) return;
  const t = e.transform, { id } = e, { tick } = world;
  r.pace = pace(id, r.nature.wits);
  const age = (tick + id * 79) % (240 + id % 91);
  if (!mood.watch && age < 54 + r.nature.expression * 35) {
    let angle = t.yaw + (id % 2 ? 1 : -1) * 1.48, best = 30;
    for (const fire of world.systems.districts?.fires ?? []) {
      const dx = fire.x - t.x, dz = fire.z - t.z, d = Math.hypot(dx, dz);
      if (d >= best || dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw) > 0) continue;
      best = d;
      angle = Math.atan2(-dz, dx);
    }
    mood.watch = [t.x + 3 * Math.cos(angle), t.y + 0.65, t.z - 3 * Math.sin(angle)];
  }
  // Alternate helpers and recipients. Let go before the elbow straightens.
  if (group.slot % 2 || r.nature.company < 0.36 || mood.pain > 0.2 || falter(id, tick) > 0) return;
  for (const other of drawn.values()) {
    const b = other.e, mate = b.civilian?.survivor;
    if (!mate || mate.slot !== group.slot + 1 || mate.leader !== group.leader || mate.mode !== 'follow' ||
        !b.civilian?.adult || b.infected || b.hidden || b.health.current <= 0 || other.armed || other.d.figure.mode !== 'up') continue;
    const dx = b.transform.x - t.x, dz = b.transform.z - t.z;
    const ahead = dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw);
    if (Math.hypot(dx, dz) > 0.89 || ahead < -0.12 || Math.abs(b.transform.y - t.y) > 0.17) return;
    return b;
  }
}
