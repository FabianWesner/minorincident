import { allyState } from '../../sim/npc/types';
import type { LabAllySetup } from '../../sim/level/labFixture';
import { l3 } from './data';

export const setupLabAlly: LabAllySetup = (e, c, ally, leaderId) => {
  if (!(ally.role !== 'firefighter' && !ally.weapon && ally.role !== 'civilian')) return;
  // The L3 allied fighter v2 setup (LevelThreeCollapse.officer/fallback): a gun, engaged, a post or a squad slot.
  const role = ally.role ?? 'officer',
    leader = leaderId,
    f = l3.officers.squad,
    slot = ally.slot ?? 0;
  c.ally = {
    ...allyState(role, leader ? null : { x: e.transform.x, z: e.transform.z }, !leader),
    gun: {
      ...(role === 'soldier' ? l3.soldiers.gun : leader ? f.gun : l3.officers.gun),
    },
    engaged: true,
    runSpeed: f.moveMs,
  };
  if (leader)
    c.ally.follow = {
      targetId: leader,
      slot,
      minM: f.minFollowM,
      maxM: f.maxFollowM,
      engageM: f.engageM,
      leashM: f.leashM,
      breakFree: { ...f.breakFree },
      moveMs: f.moveMs - slot * f.slowerMs,
    };
  e.health = {
    current: role === 'soldier' ? l3.soldiers.hp : l3.officers.hp,
    max: role === 'soldier' ? l3.soldiers.hp : l3.officers.hp,
  };
};
