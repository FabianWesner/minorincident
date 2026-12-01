/** Level 3 views: the highway checkpoint set-piece props. */
import type { LevelViews } from '../../../render/levelView';
import { L3Props } from './L3Props';

export const levelThreeViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L3' || !host.materials) return [];
    const props = new L3Props(host.world, host.materials);
    return [{ object: props, load: () => props.load(), update: () => props.update(), dispose: () => props.dispose() }];
  },
};
