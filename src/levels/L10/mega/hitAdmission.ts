import { l10Services } from '../services';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { actionTraits } from '../../../data/actions/catalog';
import { worldFlag } from '../../../sim/level/worldFlags';
/** The cure makes the pursuer mortal; each rocket identity bills its persistent body once. */
export function installPursuitHitAdmission(world: SimWorld): () => void {
  return l10Services(world).concernHooks.hitAdmission.install(event => {
    if (event.type === 'damage.screening') {
      if (world.entities.get(event.targetId)?.infected?.pursuit && worldFlag(world, 'bossVulnerable'))
        return { hit: { ...event.hit, permanent: true } };
    }
    if (event.type === 'damage.admitting') {
      const target = world.entities.get(event.targetId);
      if (!target?.infected?.pursuit || !actionTraits(event.hit.actionId)?.rocket || event.hit.type !== 'explosive') return;
      const ids = (target.infected.megaRocketIds ??= []);
      if (ids.includes(event.hit.attackId)) {
        return { claim: true };
      }
      ids.push(event.hit.attackId);
      if (ids.length > 64) ids.shift();
    }
    return undefined;
  });
}
