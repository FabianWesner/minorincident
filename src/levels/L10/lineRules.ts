/** When the lines on the road and at the console may be said: each belongs to its place, and a warning does not wait behind talk. */
import type { StoryLineRule } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import { levelTenDialogue } from './dialogue';

/** She has not come farther than this on her way east. */
const before = (x: number) => (world: SimWorld) => (world.entities.get(1)?.transform.x ?? 0) < x;
const whenever = (still: (states: Record<string, boolean>) => boolean) => (world: SimWorld) => {
  const states = world.systems.missions?.state.states;
  return !!states && still(states);
};
const onRoad = whenever(s => !s['cure-installed']);

const rules: Record<string, StoryLineRule> = {
  'L10.farmstead': { waitsS: 10, holds: before(700) },
  'L10.mega-roar': { urgent: true, waitsS: 1.5, holds: whenever(s => s['mega-reveal-active']) },
  'L10.mega-identity': { urgent: true, waitsS: 3, holds: onRoad },
  'L10.hide-gap': { waitsS: 4, holds: onRoad },
  'L10.armory': { waitsS: 8, holds: before(1049) },
  'L10.finale-0': { waitsS: 6, holds: before(1300) },
  'L10.finale-1': { waitsS: 4, holds: before(1165) },
  'L10.finale-2': { urgent: true, waitsS: 3, holds: before(1205) },
  'L10.finale-3': { waitsS: 2.5, holds: before(1225) },
  'L10.finale-4': { waitsS: 3, holds: before(1245) },
  'L10.finale-5': { urgent: true, waitsS: 3, holds: before(1275) },
  'L10.finale-6': { waitsS: 3, holds: before(1330) },
  'L10.sinkhole-warning': { urgent: true, waitsS: 2, holds: before(1330) },
  'L10.finale-7': { waitsS: 4, holds: before(1345) },
  'L10.finale-8': { waitsS: 4, holds: before(1390) },
  'L10.finale-9': { urgent: true, waitsS: 5, holds: before(1450) },
  'L10.mega-burst': { urgent: true, waitsS: 1, holds: whenever(s => !s['cure-cable-cut'] && !s['mega-dead']) },
  'L10.cable-cut': { urgent: true, waitsS: 2, holds: whenever(s => !s['charge-ready'] && !s['mega-dead']) },
  'L10.release': { urgent: true, waitsS: 4, holds: whenever(s => !s['cure-released']) },
};

/** Whoever says it in Sam's place says it at the same moment. */
export const lineRules: Readonly<Record<string, StoryLineRule>> = {
  ...rules,
  ...Object.fromEntries(
    Object.entries(rules).flatMap(([id, rule]) => (`${id}.reyes` in levelTenDialogue ? [[`${id}.reyes`, rule] as const] : [])),
  ),
};
