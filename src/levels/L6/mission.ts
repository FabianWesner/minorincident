import { levelSixDialogue as dialogue } from './dialogue';
import { l6 } from './data';
import { serviceDoorAnchorZ } from './stationShell';
import { l6PhotoSpots } from '../../content/photoSpots';
import type { Anchor, MissionDef } from '../../sim/missions/types';
import type { DistrictId } from '../../content/districts/types';
export function levelSixMission(resolve: (district: DistrictId, name: string) => Anchor): MissionDef {
  const def: MissionDef = {
    id: 'L6',
    briefing: dialogue['L6.briefing'],
    anchors: {},
    gates: {},
    items: ['headlamp'],
    states: ['breached', 'abandoned', 'platform', 'exited'],
    counters: [],
    checkpoints: [...l6.checkpoints],
    steps: [],
    finish: ['exit'],
    onStart: [],
    onComplete: [{ kind: 'cinematic', id: 'night' }],
  };
  for (const name of [
    'player-start',
    'maintenance-a',
    'maintenance-b',
    'tunnel-start',
    'mid-tunnel',
    'exit-platform',
    'night-exit',
  ]) {
    const at = resolve('D-SUBWAY', name);
    // The generated service-door anchors lie on the door line inside the solid back wall (stationShell.ts).
    def.anchors[name] = name.startsWith('maintenance-') ? { ...at, z: Math.max(at.z, serviceDoorAnchorZ) } : at;
  }
  for (const [name, , sharedAnchor] of l6PhotoSpots)
    def.anchors[`photo-${name}`] = resolve('D-SUBWAY', sharedAnchor ?? `photo-${name}`);
  const ids = ['shelter', 'stop', 'retreat', 'exit'];
  const states = ['breached', 'abandoned', 'platform', 'exited'];
  const texts = [
    'Look around the shelter',
    'Stop the infected',
    'Cover the retreat through the tunnel',
    'Bring the survivors into the night',
  ];
  const anchors = ['player-start', 'maintenance-a', 'exit-platform', 'night-exit'];
  def.steps = ids.map((id, i) => ({
    id,
    type: 'custom',
    text: texts[i],
    anchor: anchors[i],
    waypoint: i >= 2,
    start: i ? { kind: 'objectives', ids: [ids[i - 1]], mode: 'all' } : { kind: 'start' },
    complete: { kind: 'state', key: states[i], equals: true },
    fail: [],
  }));
  (def.cinematics ??= {}).night = {
    seconds: 6,
    caption: l6.caption,
    position: [259, 14, 31],
    target: [272, 4.9, 16],
    // Escaped residents are hidden; the courier may stop anywhere beyond the stairs.
    followsCourier: true,
    actions: [],
  };
  return def;
}
