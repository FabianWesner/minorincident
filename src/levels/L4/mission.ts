import { l4AlphaEmergence, l4BreakableLine } from './layout';
import { levelFourDialogue as dialogue } from './dialogue';
import { l4, l4Anchors, l4CollapseGroups } from './data';
import { l4BreachSides } from './perimeter';
import type { Anchor, MissionDef, ObjectiveDef, Trigger } from '../../sim/missions/types';
import type { DistrictId } from '../../content/districts/types';

/**
 * L4 "The Safe City Falls" objective graph (E22 section 4): ride -> quartermaster (machine gun) -> ~30 s of free fighting -> the
 * siren (calls squad Bravo, pulls the horde) -> the cellar key at the armoury truck on Lakeshore east -> run to the cellar -> bar the cellar door (PO 2026-12-16: no hold, no wall; the horde is too big
 * to beat, moving between the waypoints is the challenge). Beats are driven by `LevelFourWar` through mission states; the army's lines
 * fall on the collapse director's beats in the background, and the siren (or the director's last beat) calls "Fall back!". No fail timer, no reward screen:
 * the barred cellar door completes the level (after the battle has gone on above for a while) and the campaign continues into L5.
 */
export function levelFourMission(resolve: (district: DistrictId, name: string) => Anchor): MissionDef {
  const def: MissionDef = {
    id: 'L4',
    briefing: dialogue['L4.briefing'],
    anchors: {},
    gates: {},
    items: ['machine-gun'],
    states: ['arrived', 'gun', 'turned', 'siren-armed', 'line-broken', 'descended', 'barred', 'done'],
    counters: [],
    checkpoints: [...l4.checkpoints],
    steps: [],
    finish: ['wait'],
    onStart: [{ kind: 'radio', id: 'L4.briefing' }],
    onComplete: [],
  };
  // PO 2026-11-08: opening-fight reveals stay in radio/HUD; the gameplay camera always follows the courier.
  // PO 10-23: the first wall breach (an Alpha tore the wire down; the pile floods in).
  for (const side of l4BreachSides) {
    def.anchors[`l4-breach-${side}`] = resolve('D-FAIR', `l4-breach-${side}`);
    def.anchors[`l4-breach-${side}`].radius = 4;
  }
  for (const name of [...l4AlphaEmergence.map(e => e.anchor), ...l4BreakableLine.flatMap(line => Object.values(line.anchors))])
    def.anchors[name] = resolve('D-FAIR', name);
  for (const name of [...Object.keys(l4Anchors), ...l4CollapseGroups.map((_, i) => `l4-street-edge-${i}`)])
    def.anchors[name] = resolve('D-FAIR', name);
  for (const name of ['kessler-cellar-door', 'metro-entrance', 'town-hall-steps']) def.anchors[name] = resolve('D-FAIR', name);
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
  for (const name of ['l4-cellar-in']) def.anchors[name] = resolve('D-FAIR', name);
  def.anchors['l4-quartermaster'].radius = 1.4;
  def.anchors['l4-cellar-door'].radius = 1.4;
  def.anchors['l4-brace'].radius = 1.3;
  def.anchors['l4-plaza'].radius = 6;
  def.anchors['l4-armoury'].radius = 1.5;
  def.anchors['l4-siren'].radius = 1.5;
  const step = (
    id: string,
    type: ObjectiveDef['type'],
    text: string,
    anchor: string,
    complete: Trigger,
    start: ObjectiveDef['start'],
  ): ObjectiveDef => {
    const s: ObjectiveDef = { id, type, text, anchor, start, complete, fail: [] };
    def.steps.push(s);
    return s;
  };
  const after = (...ids: string[]): ObjectiveDef['start'] => ({ kind: 'objectives', ids, mode: 'all' });
  const state = (key: string): Trigger => ({ kind: 'state', key, equals: true });
  step('ride', 'custom', 'Ride into Fairhaven with the convoy', 'l4-plaza', state('arrived'), { kind: 'start' }).onComplete = [
    { kind: 'checkpoint', id: 'arrival' },
  ];
  const qm = step(
    'quartermaster',
    'interact',
    'Report to the quartermaster',
    'l4-quartermaster',
    // Reporting is the interaction; she has the gun when it has been handed over (war/issue.ts).
    { kind: 'all', triggers: [{ kind: 'interact', anchor: 'l4-quartermaster', seconds: l4.calm.issueS }, state('gun')] },
    after('ride'),
  );
  qm.onComplete = [{ kind: 'grant', item: 'machine-gun' }];
  // PO 2026-12-16: no hold and no wall. Three runs through the horde: the cellar key, the town-hall siren, then the escape street.
  const run = (id: string, text: string, anchor: string, seconds: number, start: ObjectiveDef['start']) =>
    step(id, 'interact', text, anchor, { kind: 'interact', anchor, seconds }, start);
  // PO 2026-12-17 (verbatim): "Pick up MP. 30s of free fighting. The situation gets worse. 1. Checkpoint: ring the sirene (which lets
  // solidiers arrive and support the fight) 2. Get the key (put it to the bottom right side of the map, so the user needs to walk and
  // fight more Zombies on the way 3. Cellar". Each objective names its reason.
  const hold = step('hold', 'custom', 'Hold out: the camp is under attack', 'l4-quartermaster', state('siren-armed'), after('quartermaster'));
  hold.waypoint = false;
  run('siren', 'Ring the siren: it calls the reserve and pulls the horde away', 'l4-siren', l4.opening.sirenS, after('hold'));
  run('key', 'Get the key to Kessler’s cellar from the abandoned armoury truck', 'l4-armoury', l4.opening.keyS, after('siren'));
  run('hide', "Run to Kessler's cellar via Metro Road and Harbor Street", 'l4-cellar-door', l4.cellar.interactS, after('key'));
  step(
    'bar',
    'interact',
    'Bar the cellar door',
    'l4-brace',
    { kind: 'interact', anchor: 'l4-brace', seconds: l4.cellar.barS },
    after('hide'),
  );
  def.guaranteedWeapons = [{ action: l4.machineGun.id, by: qm.id }];
  step('wait', 'custom', 'Stay down', 'l4-brace', state('done'), after('bar')).waypoint = false;
  return def;
}
