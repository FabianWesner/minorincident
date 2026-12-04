import { allyState } from '../../sim/npc/types';
import type { LabAllySetup } from '../../sim/level/labFixture';
import { l4 } from './data';

export const setupLabAlly: LabAllySetup = (e, c, ally) => {
  if (!(ally.role !== 'firefighter' && (!!ally.weapon || ally.role === 'civilian'))) return;
  // The L4 allied fighter v3 setup (LevelFourWar.spawnSoldiers / engageAll): soldier rifle, HMG crew, armed civilians.
  const w = ally.weapon ?? 'rifle',
    role = ally.role ?? 'soldier',
    post = { x: e.transform.x, z: e.transform.z };
  const gun =
    w === 'hmg'
      ? l4.soldiers.hmg
      : w === 'rifle'
        ? l4.soldiers.rifle
        : w === 'pistol'
          ? l4.civilians.pistol
          : w === 'hunting-rifle'
            ? l4.civilians.rifle
            : null;
  c.ally = {
    ...allyState(role, gun ? post : null, !!gun),
    engaged: true,
    runSpeed: 3.4,
    ...(gun
      ? {
          gun: { ...gun },
          weapon: (w === 'rifle' || w === 'hmg' || w === 'pistol' || w === 'hunting-rifle' ? w : 'rifle') as 'rifle',
          range: gun.rangeM,
        }
      : { melee: { ...l4.civilians.melee }, range: 8 }),
  };
  e.health = {
    current: role === 'soldier' ? l4.soldiers.hp : l4.civilians.hp,
    max: role === 'soldier' ? l4.soldiers.hp : l4.civilians.hp,
  };
  if (e.appearance) e.appearance.handProp = w === 'hmg' ? 'rifle' : w;
};
