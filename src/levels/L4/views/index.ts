/** Level 4 views: the military perimeter wall (added early, before the courier pin, and updated at the start of the frame). */
import type { LevelViews } from '../../../render/levelView';
import { MilitaryPerimeter } from './MilitaryPerimeter';

export const levelFourViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'early' || !host.world.systems.missions?.state.l4) return [];
    const perimeter = new MilitaryPerimeter(host.world);
    return [{ object: perimeter, stage: 'early', update: () => perimeter.update(), dispose: () => perimeter.dispose() }];
  },
};
