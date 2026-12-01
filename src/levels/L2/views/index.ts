/** Level 2 views: the fire-station and market set-piece props (L2Props, which owns the rescue props). */
import type { LevelViews } from '../../../render/levelView';
import { L2Props } from './L2Props';

export const levelTwoViews: LevelViews = {
  create: (host, stage) => {
    if (stage !== 'actors' || host.world.scenario !== 'L2' || !host.materials) return [];
    const props = new L2Props(host.world, host.materials);
    return [{ object: props, update: () => props.update(), dispose: () => props.dispose() }];
  },
};
