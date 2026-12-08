import type { MeanRow } from '../../../accept/tenRunRows';
import { measureFollowerPaceGroup } from '../../../accept/followerPace';
import { globalTargets } from '../../targets';
import { lookTarget } from './targets';
const pace: MeanRow['read'] = run => Object.fromEntries((run.threat?.phases ?? [])
  .filter(phase => phase.key.startsWith('step/'))
  .flatMap(phase => {
    // Only pace measured against a group counts: before the first rescue the corgi walks alone.
    const measured = measureFollowerPaceGroup(phase.followerSpeeds, run.threat?.companionIds ?? []);
    return measured.rows.filter(row => row.ratio !== null).map(row => [`${phase.key}/${row.id}`, row.ratio]);
  }));
export const meanRows: readonly MeanRow[] = [
  { id: lookTarget.id, clause: 'mean player/group attack starts per minute', target: lookTarget.perMinute,
    replaces: ['real player/group windups per minute'], read: run => {
      const phase = run.threat?.phases.find(row => row.key === lookTarget.window);
      return { value: phase ? phase.attacksPerMinute + phase.groupAttacksPerMinute : null };
    } },
  { id: 'L5-08', clause: 'mean per-follower shared-stretch pace ratio', get target() { return globalTargets.followerPace.ratio; },
    replaces: ['observed human follower pace versus phase group median'], perFollower: true, read: pace },
  { id: 'G-13', clause: 'mean per-follower shared-stretch pace ratio', get target() { return globalTargets.followerPace.ratio; },
    replaces: ['each observed follower median versus its phase group median'], perFollower: true, read: pace },
];
