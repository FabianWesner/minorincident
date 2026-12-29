/** Neighbourhood hearing keeps the authored six-metre floor through cover. Only the courier's running and gunfire
 * expand it; the same hearing keeps an existing chase tracked while facing or cover would hide its target. */
import type { InfectedSenses } from '../../sim/ai/infected/senses';

export const neighbourhoodSenses: InfectedSenses = {
  tracks(_world, sensor, actor, target, targetId) {
    return sensor.hears(actor, target, targetId) || sensor.visibleTrack(actor, target);
  },
  hears(world, sensor, actor, target) {
    const squared = (target.x - actor.transform.x) ** 2 + (target.z - actor.transform.z) ** 2;
    if (squared <= 36) return true;
    if (squared > 144) return false;
    const player = world.entities.get(1);
    if (!player || (target.x - player.transform.x) ** 2 + (target.z - player.transform.z) ** 2 > 0.01) return false;
    if (sensor.shotActive(1)) return true;
    const v = player.survivor?.velocity;
    return squared <= 81 && !!v && v.x * v.x + v.z * v.z > 9;
  },
};
