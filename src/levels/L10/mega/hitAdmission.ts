import type { SimWorld } from '../../../sim/root/SimWorld';
import { actionTraits } from '../../../data/actions/catalog';
import { worldFlag } from '../../../sim/level/worldFlags';
/** The cure makes the pursuer mortal; each rocket identity bills its persistent body once. */
export function installPursuitHitAdmission(world: SimWorld): () => void {
  const damage = world.systems.combat!.damage;
  const screen = damage.observations.on('damage.screening', event => {
    if (event.type !== 'damage.screening') return;
    if (world.entities.get(event.targetId)?.infected?.pursuit && worldFlag(world, 'bossVulnerable'))
      damage.replaceScreenHit(event.targetId, { ...event.hit, permanent: true });
  });
  const admission = damage.observations.on('damage.admitting', event => {
    if (event.type !== 'damage.admitting') return;
    const target = world.entities.get(event.targetId);
    if (!target?.infected?.pursuit || !actionTraits(event.hit.actionId)?.rocket || event.hit.type !== 'explosive') return;
    const ids = (target.infected.megaRocketIds ??= []);
    if (ids.includes(event.hit.attackId)) {
      damage.rejectHit(target.id);
      return;
    }
    ids.push(event.hit.attackId);
    if (ids.length > 64) ids.shift();
  });
  return () => {
    screen();
    admission();
  };
}
