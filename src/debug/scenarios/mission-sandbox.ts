import { levelTool } from '../../sim/level/levelTools';
import { sandboxMissionId, type SandboxMissionId, type MissionDef, type ObjectiveType, type Trigger } from '../../sim/missions/types';
/** Every completion comes from a real sim condition or mission entry point; cheats are tested separately. */
export function missionSandbox(type: ObjectiveType = 'reach'): MissionDef<SandboxMissionId> {
  const completions: Record<ObjectiveType, Trigger> = {
    reach: { kind: 'volume', anchor: 'goal', edge: 'inside' },
    interact: { kind: 'interact', anchor: 'goal', seconds: 0.6 },
    collect: {
      kind: 'all',
      triggers: [
        { kind: 'state', key: 'fuse-in', equals: true },
        { kind: 'event', type: 'item-placed', count: 2 },
      ],
    },
    custom: { kind: 'count', key: 'breakers', atLeast: 3 },
  };
  return {
    id: sandboxMissionId('mission-sandbox'),
    briefing: 'Complete the sandbox objective.',
    anchors: { goal: { x: 5, z: 0, radius: 2 }, spawn: { x: -5, z: 0, radius: 2 } },
    gates: { exit: { anchor: 'goal', open: false } },
    items: ['fuse', 'keys'],
    states: ['fuse-in', 'power'],
    counters: ['breakers'],
    checkpoints: ['C'],
    cinematics: {
      twist: {
        seconds: 2,
        caption: 'Mission successful. Outbreak not contained.',
        position: [12, 15, 12],
        target: [5, 0, 0],
        actions: [
          { kind: 'grant', item: 'keys' },
          { kind: 'gate', id: 'exit', open: true },
        ],
      },
    },
    steps: [
      {
        id: type,
        type,
        text: `Complete ${type}`,
        anchor: 'goal',
        start: { kind: 'start' },
        complete: completions[type],
        fail: [],
      },
    ],
    finish: [type],
    onStart: [{ kind: 'radio', id: levelTool('sandbox-radio') }],
    onComplete: [],
  };
}
