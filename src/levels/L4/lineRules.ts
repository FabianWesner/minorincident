/**
 * When the radio may say what: a line that comes after the fact is worse than none. The camp is attacked on the tick she gets
 * the gun, so what belongs to the quiet minutes before ends there.
 */
import type { StoryLineRule } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { L4State } from './state';
import { l4BreachSides } from './perimeter';

const when = (still: (s: L4State) => boolean) => (world: SimWorld) => {
  const s = world.systems.missions?.state.l4;
  return !!s && still(s);
};
const fighting = when(s => s.phase === 'war' || s.phase === 'collapse');

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  'L4.briefing': { holds: when(s => !s.arrivedAt) },
  'L4.welcome': { urgent: true, holds: when(s => !s.issueAt && !s.gunAt) },
  'L4.gun': { urgent: true, waitsS: 1, holds: when(s => !s.gunAt) },
  'L4.alarm': { urgent: true, waitsS: 4, holds: fighting },
  ...Object.fromEntries(
    l4BreachSides.flatMap(side => [
      [`L4.alpha-${side}`, { waitsS: 4, holds: when(s => s.phase === 'war' && !s.breaches?.[side]?.openAt) }],
      [`L4.breach-${side}`, { waitsS: 5, holds: fighting }],
    ]),
  ),
  'L4.war': { waitsS: 6, holds: fighting },
  'L4.line1': { waitsS: 6, holds: when(s => s.phase === 'war') },
  'L4.nests': { waitsS: 6, holds: when(s => s.phase === 'war') },
  'L4.armor': { waitsS: 6, holds: when(s => s.phase === 'war') },
  'L4.worse': { waitsS: 6, holds: world => !world.systems.missions?.state.states['siren-armed'] && fighting(world) },
  'L4.siren-armed': { urgent: true, holds: when(s => !s.sirenAt) },
  'L4.siren': { urgent: true, waitsS: 5, holds: when(s => !s.keyAt) },
  'L4.fallback': { urgent: true, waitsS: 4 },
  // Bravo runs in, stands at the post, and only then reports what it loses there.
  'L4.squad': { waitsS: 12, holds: when(s => !s.squadInAt && !s.keyAt) },
  'L4.squad-in': { waitsS: 10, holds: when(s => !s.keyAt) },
  'L4.squad-loss': { waitsS: 6, holds: when(s => !s.keyAt) },
  'L4.squad-half': { waitsS: 6, holds: when(s => !s.keyAt) },
  'L4.squad-lost': { waitsS: 8, holds: when(s => !s.keyAt) },
  'L4.break': { holds: when(s => !s.keyAt) },
  'L4.break-early': { holds: when(s => !s.sirenAt) },
  'L4.key': { urgent: true, holds: when(s => !s.descendAt) },
};
