/** When the lines of the escape may be said: once she holds the launcher, nobody has to be told where it lies. */
import type { StoryLineRule } from '../../presentation/levelPresentation';
import { l7EncountersOf } from './services';

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  'L7.start': { holds: world => !l7EncountersOf(world)?.state.started },
  'L7.armed': { urgent: true, waitsS: 4 },
};
