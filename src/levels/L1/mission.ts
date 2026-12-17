import { levelOneDialogue as dialogue } from './dialogue';
import type { DistrictId } from '../../content/districts/types';
import type { Anchor, MissionDef, ObjectiveDef, ObjectiveType, Trigger } from '../../sim/missions/types';
import { blockerIds } from './ids';

const fireShutter = { anchor: 'fire-bay-door', open: true, insideAnchor: 'fire-bay-trigger', blockerId: blockerIds.fireShutter, closeClearance: true };

/** L1 v2 (specs/epic-19 section 3): courier job, hand-over, accident, systemic spread, bat, fire station.
 * Coordinates come from loaded district GLB anchors; no duplicate placement coordinates. */
export function levelOneMission(resolve: (district: DistrictId, anchor: string) => Anchor): MissionDef {
  const def: MissionDef = {
    id: 'L1',
    briefing: dialogue['L1.briefing'],
    anchors: {},
    gates: {},
    items: [],
    states: [],
    counters: [],
    checkpoints: [],
    steps: [],
    finish: [],
    onStart: [{ kind: 'radio', id: 'L1.briefing' }],
    onComplete: [{ kind: 'cinematic', id: 'twist' }],
  };
  const anchor = (key: string, district: DistrictId, name: string) => {
    def.anchors[key] = resolve(district, name);
    return key;
  };
  const step = (key: string, type: ObjectiveType, text: string, at: string, complete: Trigger, after?: string[]): ObjectiveDef => {
    const prev = after ?? (def.steps.length ? [def.steps[def.steps.length - 1].id] : []);
    const s: ObjectiveDef = {
      id: key,
      type,
      text,
      anchor: at,
      start: prev.length ? { kind: 'objectives', ids: prev, mode: 'all' } : { kind: 'start' },
      complete,
      fail: [],
    };
    def.steps.push(s);
    return s;
  };
  const reach = (key: string, text: string, at: string, after?: string[]) =>
    step(key, 'reach', text, at, { kind: 'volume', anchor: at, edge: 'inside' }, after);
  const interact = (key: string, text: string, at: string, seconds = 0.6, after?: string[]) =>
    step(key, 'interact', text, at, { kind: 'interact', anchor: at, seconds }, after);
  for (const name of [
    'player-start',
    'parcel-counter',
    'lab-door',
    'lab-gate',
    'lab-exit-front',
    'lab-exit-side',
    'lab-exit-window',
    'lab-smoke-vent',
    'lab-smoke-window',
    'lab-tech-spawn',
    'lab-bike-rack',
    'garage-door',
    'garage-bat',
    'fire-bay-door',
    'fire-bay-trigger',
    'elm-horde-entry',
    ...[1, 2, 3, 4, 5, 6].map(i => `edge-in-${i}`),
  ])
    anchor(name, 'D-GROVE', name);
  // Entire completion volume is inside the open doorway, never on the apron.
  def.anchors['fire-bay-trigger'].radius = 0.65;
  def.onComplete = [{ kind: 'radio', id: 'L1.twist' }];
  // Doors that director infected emerge from (spec PO request 2026-10-07).
  for (let i = 1; i <= 80; i++) {
    try {
      anchor(`refuge-door-${i}`, 'D-GROVE', `refuge-door-${i}`);
    } catch {
      break;
    }
  }
  def.items.push('parcel', 'bat');
  def.states.push('delivered', 'exited', 'away', 'safe');
  def.checkpoints.push('accident', 'bat');
  def.gates['fire-shutter'] = fireShutter;
  const pickup = interact('pickup', 'Pick up the package at the courier depot', 'parcel-counter', 1);
  pickup.onComplete = [
    { kind: 'grant', item: 'parcel' },
    { kind: 'radio', id: 'L1.pickedUp' },
  ];
  // Completes when the technician has taken the box and walked back in (LevelOneOutbreak drives `delivered`).
  step('deliver', 'interact', 'Deliver the package to the Medical Annex', 'lab-door', {
    kind: 'state',
    key: 'delivered',
    equals: true,
  });
  // Beat 5 leaves no objective for 4 to 6 s; the objective below starts when the infected exit.
  // PO feedback 2026-10-07: the weapon objective and its marker appear at once after the exits (no gate), the world stays live.
  const escape = step('escape', 'custom', 'Get away from the facility', 'garage-door', { kind: 'state', key: 'exited', equals: true }, []);
  escape.start = { kind: 'state', key: 'exited', equals: true };
  escape.onStart = [{ kind: 'radio', id: 'L1.bang' }];
  const bat = interact('weapon', 'Find something to defend yourself', 'garage-bat', 0.6);
  // The marker sits at the garage door (visible from the street), the interaction itself stays at the bench.
  bat.onStart = [{ kind: 'marker', anchor: 'garage-door' }];
  bat.onComplete = [
    { kind: 'grant', item: 'bat' },
    { kind: 'checkpoint', id: 'bat' },
  ];
  // PO: the courier walks into the bay herself; no cinematic, auto-walk or input lock.
  const fire = reach('firestation', 'Get inside the fire station', 'fire-bay-trigger');
  fire.onStart = [{ kind: 'radio', id: 'L1.fire' }];
  fire.onComplete = [
    { kind: 'state', key: 'safe', value: true },
    { kind: 'gate', id: 'fire-shutter', open: false },
  ];
  // Guaranteed weapons (src/sim/missions/guaranteedWeapons.ts): the garage bat by the end of its step.
  def.guaranteedWeapons = [{ action: 'weapon.bat', by: bat.id }];
  def.finish = [fire.id];
  return def;
}
