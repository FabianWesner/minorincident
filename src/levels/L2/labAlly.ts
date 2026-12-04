import { allyState } from '../../sim/npc/types';
import type { LabAllySetup } from '../../sim/level/labFixture';
import { l2 } from './data';

export const setupLabAlly: LabAllySetup = (e, c, ally) => {
  if (!(ally.role === 'firefighter')) return;
  // The L1/L2 allied firefighter (axe swing, l2.allies.firefighter numbers), engaged where he stands.
  c.ally = { ...allyState('firefighter', { x: e.transform.x, z: e.transform.z }), engaged: true };
  e.health = { current: l2.allies.firefighter.hp, max: l2.allies.firefighter.hp };
};
