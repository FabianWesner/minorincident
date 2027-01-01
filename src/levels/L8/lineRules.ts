/** When the lines of the zoo may be said: each belongs to its place and its moment, and a warning does not wait behind a story. */
import type { StoryLineRule } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import { l8Of } from './access';
import type { L8ArenaState } from './L8BossArenas';

const zoo = (world: SimWorld) => l8Of(world.systems.missions);
const calm = (world: SimWorld) => !zoo(world)?.breached;
const protecting = (world: SimWorld) => !!zoo(world)?.protecting();
const phase = (world: SimWorld, id: L8ArenaState['id']) => zoo(world)?.state.arenas.find(a => a.id === id)?.phase ?? 0;
/** On the way to these animals, before she has met them. */
const ahead = (id: L8ArenaState['id']): StoryLineRule => ({ urgent: true, waitsS: 6, holds: world => phase(world, id) === 0 });
/** While she is among them. */
const among = (id: L8ArenaState['id']): StoryLineRule => ({
  waitsS: 6,
  holds: world => phase(world, id) > 0 && phase(world, id) < 3,
});
/** The walk from the entrance to the plaza. */
const walk: StoryLineRule = { waitsS: 7, holds: world => !calm(world) && !protecting(world) && phase(world, 'flamingo') === 0 };
const shock: StoryLineRule = { urgent: true, waitsS: 3, holds: protecting };

export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  'L8.gate-soldier': { holds: calm },
  'L8.gate-toast': { waitsS: 1 },
  'L8.nadia-path': { waitsS: 1, holds: calm },
  'L8.hale-greeting': { waitsS: 9, holds: calm },
  'L8.nadia-safe': { waitsS: 4, holds: calm },
  'L8.hale-breach': shock,
  'L8.hale-enclosures': shock,
  'L8.soldier-enclosures': shock,
  'L8.survivor-joined': { waitsS: 2 },
  'L8.infection-setup': walk,
  'L8.infection-feed-store': walk,
  'L8.broadcast': walk,
  'L8.route-flamingo': ahead('flamingo'),
  'L8.route-flamingo.soldier': ahead('flamingo'),
  'L8.route-lion': ahead('lion'),
  'L8.route-lion.soldier': ahead('lion'),
  'L8.route-monkey': ahead('monkey'),
  'L8.route-monkey.soldier': ahead('monkey'),
  'L8.route-zebra': ahead('zebra'),
  'L8.route-zebra.soldier': ahead('zebra'),
  'L8.route-gorilla': ahead('gorilla'),
  'L8.route-gorilla.soldier': ahead('gorilla'),
  'L8.route-elephant': ahead('elephant'),
  'L8.route-elephant.soldier': ahead('elephant'),
  'L8.story-flamingo': among('flamingo'),
  'L8.story-lion': among('lion'),
  'L8.story-monkey': among('monkey'),
  'L8.story-zebra': among('zebra'),
  'L8.story-gorilla': among('gorilla'),
  'L8.nadia-elephant': among('elephant'),
  'L8.hale-dying': { urgent: true },
  'L8.departure': { urgent: true },
};
/** What the animals do right now: late it would be wrong, so it is said at once or not at all. */
export const arenaCall: StoryLineRule = {
  urgent: true,
  waitsS: 1.5,
  holds: world => !!zoo(world)?.state.arenas.some(a => a.phase > 0 && a.phase < 3),
};
