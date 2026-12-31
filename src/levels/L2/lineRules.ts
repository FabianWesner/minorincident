/** When the lines of the rescue may be said: a shout belongs to its moment, and an order does not wait behind small talk. */
import type { StoryLineRule } from '../../presentation/levelPresentation';

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  'L2.briefing': { holds: world => !world.systems.missions?.state.states.alarm },
  'L2.captain': { holds: world => !world.systems.missions?.state.states.alarm },
  'L2.call': { urgent: true, waitsS: 5 },
  'L2.dispatch': { waitsS: 8, holds: world => !world.systems.missions?.state.states['doors-open'] },
  'L2.doors': { urgent: true, waitsS: 4 },
  'L2.radio': { urgent: true },
  'L2.checkpoint': { waitsS: 5 },
  'L2.keepBack': { waitsS: 3 },
  'L2.runKid': { waitsS: 3 },
};
