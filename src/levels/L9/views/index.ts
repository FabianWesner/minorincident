/** Level 9 views: the crossing and bus-route set-piece props. */
import type { LevelViews } from '../../../render/levelView';
import { L9Props } from './L9Props';

export const levelNineViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L9' || !host.materials) return [];
    const props = new L9Props(host.world, host.materials);
    return [{ object: props, load: () => props.load(), update: alpha => props.update(alpha), dispose: () => props.dispose() }];
  },
};
