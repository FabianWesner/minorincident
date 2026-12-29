import { isMega } from '../data/megaPresentation';
import type { SimWorld } from '../sim/root/SimWorld';
import type { HordePoint } from './HordeClusters';
import type { EntitySnapshot } from '../sim/world/types';
import type { SoundPosition } from '../data/audioEvents';

/** Use the telegraph's camera visibility and the sim's sight blockers, including gates/curtains. */
export function isMusicThreat(
  entity: EntitySnapshot,
  listener: SoundPosition,
  inView: (position: SoundPosition) => boolean,
  lineOfSight: (from: SoundPosition, to: SoundPosition) => boolean,
): boolean {
  return (
    !entity.hidden &&
    !!entity.infected &&
    !entity.infected.hidden &&
    entity.health.current > 0 &&
    entity.infected.state !== 'dead' &&
    Math.hypot(entity.transform.x - listener.x, entity.transform.z - listener.z) <= 12 &&
    inView(entity.transform) &&
    lineOfSight(listener, entity.transform)
  );
}

/** Refresh the reusable horde points and count visible nearby threats. */
export function collectMusicThreats(
  world: SimWorld,
  player: EntitySnapshot,
  points: HordePoint[],
  pool: HordePoint[],
  offscreen: (p: SoundPosition) => boolean,
): number {
  let alerted = 0;
  points.length = 0;
  let index = 0;
  for (const e of world.entities.iterate())
    if (e.infected && !isMega(e) && e.health.current > 0) {
      let p = pool[index];
      if (!p) {
        p = { id: 0, x: 0, z: 0 };
        pool[index] = p;
      }
      index++;
      p.id = e.id;
      p.x = e.transform.x;
      p.z = e.transform.z;
      points.push(p);
      if (
        isMusicThreat(
          e,
          player.transform,
          p => !offscreen(p),
          (a, b) => world.systems.infected?.humanPerception?.lineOfSight(a, b) ?? world.systems.combat?.query.visible(a, b) ?? true,
        )
      ) {
        alerted++;
      }
    }
  return alerted;
}
