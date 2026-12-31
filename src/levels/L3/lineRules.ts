/** When the station's lines may be said: each belongs to its moment, and the attack does not wait for the armory table. */
import { ticks } from '../../core/maths';
import type { StoryLineRule } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import { l3 } from './data';
import type { L3State } from './state';

const when = (still: (s: L3State) => boolean) => (world: SimWorld) => {
  const s = world.systems.missions?.state.l3;
  return !!s && still(s);
};
const unarmed = when(s => s.phase === 'yard' && !s.handgunAt),
  quiet = when(s => s.phase === 'yard');

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  // She has read it before she began; the sergeant does not wait for it.
  'L3.briefing': { holds: world => world.tick < ticks(l3.armory.briefingAtS) },
  'L3.sergeant': { holds: unarmed },
  'L3.sergeant.alone': { holds: unarmed },
  'L3.handgun': { waitsS: 4, holds: quiet },
  'L3.handgun.alone': { waitsS: 4, holds: quiet },
  'L3.attack': { urgent: true, waitsS: 5, holds: when(s => s.phase === 'attack') },
  'L3.fallback': { urgent: true, waitsS: 6, holds: when(s => !s.crossedAt) },
  'L3.dispatch': { waitsS: 8, holds: when(s => !s.crossedAt) },
  'L3.alone': { waitsS: 8, holds: when(s => !s.crossedAt) },
  'L3.army': { urgent: true, waitsS: 5, holds: when(s => !s.evacRadio) },
  'L3.evac1': { waitsS: 5, holds: when(s => (s.evacRadio ?? 0) < 2) },
  'L3.evac2': { waitsS: 5, holds: when(s => (s.evacRadio ?? 0) < 3) },
  'L3.evac3': { urgent: true, waitsS: 5 },
};
