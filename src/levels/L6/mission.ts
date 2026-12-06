import { levelSixDialogue as dialogue } from './dialogue';
import { l6 } from './data';
import { exitViewAnchorId, l6PhotoSpots } from '../../content/photoSpots';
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
    ...l6PhotoSpots.map(([n]) => `photo-${n}`),
  ]) {
    const districtAnchor = name === 'photo-l6-exit-night' ? exitViewAnchorId : name;
    def.anchors[name] = resolve('D-SUBWAY', districtAnchor);
  }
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
