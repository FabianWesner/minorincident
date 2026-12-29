import { levelFiveDialogue as dialogue } from './dialogue';
import { l5, l5Survivors } from './data';
import type { Anchor, MissionDef, ObjectiveDef, Trigger } from '../../sim/missions/types';
import type { DistrictId } from '../../content/districts/types';

/**
 * L5 "Aftermath" objective graph (E23 section 4): unbar the cellar door and step out -> look for anyone still alive (five survivors,
 * found in any order by standing next to them; the sign-of-life cues guide the search; the hiding places draw no ring or pin, Q-302 PO 10-31) -> lead
 * whoever is left to the Metro station, where the shutter rolls shut behind the group. No fail timer and no fail on a survivor's
 * death; the level is completable with zero survivors. Beats are driven by `LevelFiveAftermath` through mission states.
 */
export function levelFiveMission(resolve: (district: DistrictId, name: string) => Anchor): MissionDef {
  const def: MissionDef = {
    id: 'L5',
    briefing: dialogue['L5.briefing'],
    anchors: {},
    gates: {},
    items: [],
    states: ['emerged', 'searching', 'accounted', 'at-metro', 'sheltered'],
    counters: [],
    checkpoints: [...l5.checkpoints],
    steps: [],
    finish: ['metro'],
    onStart: [{ kind: 'radio', id: 'L5.hours' }],
    onComplete: [],
  };
  const names = [
    'l5-cellar-in',
    'l5-shotgun',
    'l5-metro-shutter',
    'l5-brace',
    'l5-cellar-door',
    'l5-out',
    'l5-plaza',
    'l5-metro-foot',
    'kessler-cellar-door',
    'metro-entrance',
    'town-hall-steps',
    ...l5Survivors.flatMap(s => [`l5-ring-${s.key}`, `l5-hide-${s.key}`, `l5-out-${s.key}`]),
  ];
  for (const name of names) def.anchors[name] = resolve('D-FAIR', name);
  for (let i = 1; i <= 200; i++) {
    try {
      def.anchors[`refuge-door-${i}`] = resolve('D-FAIR', `refuge-door-${i}`);
    } catch {
      break;
    }
  }
  for (let i = 1; i <= 9; i++) {
    try {
      def.anchors[`edge-in-${i}`] = resolve('D-FAIR', `edge-in-${i}`);
    } catch {
      break;
    }
  }
  // The existing shutter spans the 2.8 m entrance; open until its two-second descent ends.
  def.anchors['l5-metro-shutter'].radius = 1.4;
  def.gates['l5-metro-shutter'] = { anchor: 'l5-metro-shutter', open: true };
  def.anchors['l5-brace'].radius = 1.3;
  def.anchors['l5-metro-foot'].radius = l5.metro.triggerM;
  def.anchors['l5-plaza'].radius = 6;
  for (const s of l5Survivors) def.anchors[`l5-ring-${s.key}`].radius = l5.survivors.reachM;
  // The front-left tread reads between the street-side pillars in the approach camera.
  // Every point inside the drawn ring lies in the real arrival box behind the shutter.
  const door = def.anchors['l5-metro-shutter'];
  def.anchors['l5-metro-in'] = { x: door.x - 0.3, y: 0.94, z: door.z - 1.31, radius: 0.65, yaw: 0 };
  const step = (
    id: string,
    text: string,
    anchor: string,
    complete: Trigger,
    start: ObjectiveDef['start'],
    type: ObjectiveDef['type'] = 'custom',
  ): ObjectiveDef => {
    const s: ObjectiveDef = { id, type, text, anchor, start, complete, fail: [] };
    def.steps.push(s);
    return s;
  };
  const after = (...ids: string[]): ObjectiveDef['start'] => ({ kind: 'objectives', ids, mode: 'all' });
  const state = (key: string): Trigger => ({ kind: 'state', key, equals: true });
  step(
    'emerge',
    'Unbar the cellar door',
    'l5-brace',
    { kind: 'interact', anchor: 'l5-brace', seconds: l5.emerge.interactS },
    { kind: 'start' },
    'interact',
  );
  const look = step('look', 'Look for anyone still alive', 'l5-plaza', state('accounted'), {
    kind: 'state',
    key: 'searching',
    equals: true,
  });
  look.waypoint = false;
  look.onStart = [{ kind: 'radio', id: 'L5.search' }];
  const metro = step('metro', 'Lead the survivors down into the Metro', 'l5-metro-in', state('sheltered'), after('look'));
  metro.onStart = [{ kind: 'radio', id: 'L5.accounted' }];
  metro.onComplete = [{ kind: 'radio', id: 'L5.twist' }];
  // Guaranteed (PO 2026-12-17): the optional cellar shotgun is handed over once she is out of the cellar and searching.
  def.guaranteedWeapons = [{ action: 'weapon.shotgun', by: look.id, at: 'start', line: 'L5.found-shotgun' }];
  return def;
}
