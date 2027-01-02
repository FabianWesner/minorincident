import { filmStage, type FilmRole } from '../../../render/filmStage';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l8Of } from '../access';

/** Everyone walking round him stays on the rim of the lying capsule. Only the
 * courier pushing out of the pocket can travel inside it. */
export function bullRise(world: SimWorld): number {
  const her = world.entities.get(1);
  if (!her || her.hidden || her.health.current <= 0 || her.passengerOf !== undefined || (her.survivor?.knockdown?.until ?? 0) > world.tick) return 0;
  const arena = l8Of(world.systems.missions)?.state.arenas.find(a => a.id === 'elephant');
  for (const id of arena?.ids ?? []) {
    const bull = world.entities.get(id);
    if (!bull?.infected || bull.hidden || bull.health.current > 0) continue;
    const { x, z, yaw } = bull.transform,
      dx = her.transform.x - x,
      dz = her.transform.z - z,
      along = dx * Math.cos(yaw) - dz * Math.sin(yaw),
      across = dx * Math.sin(yaw) + dz * Math.cos(yaw),
      off = Math.hypot(Math.max(0, Math.abs(along) - 1.5), across),
      up = Math.min(1, (1.45 - off) / 0.74);
    // Approximate the frozen mesh above the paving, from the 1.7 m back down to the 1.4 m head.
    if (up > 0) return up * up * (3 - 2 * up) * (1.7 - 0.2 * Math.max(0, along - 0.6));
  }
  return 0;
}

/** Give her empty hands during the crossing. A story shot owns its own cast. */
export function bullCrossing({ world, view }: LevelViewHost): LevelView {
  const stage = filmStage(world),
    role: FilmRole = { does: 'stand' };
  const clear = () => {
    if (stage.roles.get(1) === role) stage.play(1, undefined);
  };
  return {
    camera() {
      if (stage.roles.has(1) && stage.roles.get(1) !== role) return;
      const rise = bullRise(world);
      if (!rise) return clear();
      role.rise = rise;
      role.bow = Math.min(0.55, rise);
      stage.play(1, role);
    },
    rideFocus(out) {
      if (stage.roles.get(1) !== role || !role.rise) return false;
      const { x, y, z } = world.entities.get(1)!.transform;
      // The eye follows her crouch. The overhead camera trails a fast rise, so
      // give it the full height of the step even when she is bent over.
      const bend = view.eye ? Math.min(0.28, role.rise * 0.4) : 0;
      out.set(x, y + role.rise - bend, z);
      return true;
    },
    dispose: clear,
  };
}
