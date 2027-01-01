import { levelSevenDialogue as dialogue } from './dialogue';
import type { Anchor, MissionDef } from '../../sim/missions/types';
import type { DistrictId } from '../../content/districts/types';
import { l7Rocket } from './data';

/** Checkpoints use the ordinary mission capture/retry path; encounters and the bus keep owning gameplay. */
export function levelSevenMission(resolve: (district: DistrictId, name: string) => Anchor): MissionDef {
  const anchors = Object.fromEntries(
    ['l7-night-exit', 'l7-rocket', 'l7-corridor-east', 'l7-corridor-west', 'l7-bus-boarding'].map(name => [name, resolve('D-FAIR', name)]),
  );
  anchors['l7-corridor-east'].radius = 6;
  anchors['l7-corridor-west'].radius = 12;
  return {
    id: 'L7',
    briefing: dialogue['L7.briefing'],
    anchors,
    gates: {},
    items: [],
    states: ['corridor-group'],
    counters: [],
    checkpoints: ['night-exit', 'rocket', 'town-edge', 'corridor'],
    onStart: [
      { kind: 'radio', id: 'L7.start' },
      { kind: 'checkpoint', id: 'night-exit' },
    ],
    onComplete: [],
    finish: ['departure'],
    // Guaranteed weapons (src/sim/missions/guaranteedWeapons.ts): the exit rocket launcher once its step is done.
    guaranteedWeapons: [{ action: l7Rocket.action, by: 'rocket' }],
    steps: [
      {
        id: 'rocket',
        type: 'custom',
        text: 'Recover the rocket launcher beside the exit',
        anchor: 'l7-rocket',
        start: { kind: 'start' },
        complete: { kind: 'event', type: 'l7.armed', count: 1 },
        fail: [],
        onComplete: [{ kind: 'checkpoint', id: 'rocket' }],
      },
      {
        id: 'corridor',
        type: 'reach',
        text: 'Bring the group to the evacuation corridor',
        anchor: 'l7-corridor-east',
        start: { kind: 'objectives', ids: ['rocket'], mode: 'all' },
        complete: { kind: 'state', key: 'corridor-group', equals: true },
        fail: [],
        onComplete: [{ kind: 'checkpoint', id: 'corridor' }],
      },
      {
        id: 'departure',
        type: 'custom',
        text: 'Get everyone aboard the bus',
        anchor: 'l7-bus-boarding',
        start: { kind: 'objectives', ids: ['corridor'], mode: 'all' },
        complete: { kind: 'event', type: 'l7.departed', count: 1 },
        fail: [],
      },
    ],
  };
}
