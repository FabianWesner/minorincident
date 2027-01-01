import { levelTenDialogue as dialogue } from './dialogue';
import type { Anchor, GuaranteedWeapon, MissionDef, ObjectiveDef, ScriptAction, Trigger } from '../../sim/missions/types';
import { cureFindPassedM, cureWeaponPickups } from './encounters';
import { cureFringeCheckpoint } from './data/story';

/** D1–D4 supply these anchor names in D-CURE. No geometry or encounter spawning lives here. */
export const cureRegions = [
  { id: 'crash-outskirts', chapter: 'Crash site and corn fields', checkpoint: 'cure-crash', minutes: 0.9, routeMetres: 210 },
  { id: 'residential-fringe', chapter: 'Farmstead and town edge', checkpoint: 'cure-residential', minutes: 0.65, routeMetres: 205 },
  { id: 'industrial-area', chapter: 'Broken farms and workshops', checkpoint: 'cure-industrial', minutes: 0.75, routeMetres: 245 },
  { id: 'military-zone', chapter: 'Restricted military zone', checkpoint: 'cure-military', minutes: 0.9, routeMetres: 275 },
  { id: 'research-campus', chapter: 'Safe research hangar', checkpoint: 'cure-research-entry', minutes: 1.3, routeMetres: 165 },
  { id: 'destroyed-corridor', chapter: 'Dispersal route', checkpoint: 'cure-corridor', minutes: 1, routeMetres: 496 },
  { id: 'dispersal-complex', chapter: 'Dispersal complex', checkpoint: 'cure-complex', minutes: 1.85, routeMetres: 148 },
] as const;
export const cureFinaleCheckpoints = ['l10-quarantine-gate', 'l10-convoy-7', 'l10-field-hospital'] as const;
export const cureCheckpoints = [
  ...cureRegions.map(r => r.checkpoint),
  ...cureFinaleCheckpoints,
  'cure-research',
  'cure-disperse-ready',
  cureFringeCheckpoint.id,
];
export const cureAnchorNames = [
  ...cureCheckpoints,
  ...cureWeaponPickups.map(p => p.anchor),
  'cure-terminal',
  'cure-canister',
  'cure-install',
  'cure-console',
  'river-exit',
  'r4-r5-seam',
] as const;

/** Finale controllers own these booleans. Charge-ready means 3,600 eligible ticks; credits-finished follows the playable epilogue. */
/** Elapsed eligible simulation ticks (durations, not absolute timestamps), available to S7/S9. */
export const cureCounters = [
  'charge-ticks',
  'console-shock-phase',
  'epilogue-ticks',
  'story-region',
  'pace-checkpoint',
  'pace-mm',
  'hangar-line',
  'hangar-line-ticks',
  'mega-reveal-ticks',
  'mega-showing-left',
  'l10-reyes-loop-ticks',
  'active-breaker',
  'finale-beat-checkpoint',
  'twist-stage',
];
export const cureStates = [
  'compact-route',
  'short-approach',
  'charge-active',
  'console-held',
  'terminal-read',
  'cure-carried',
  'cure-installed',
  'charge-ready',
  'mega-dead',
  'cure-released',
  'epilogue-finished',
  'credits-finished',
  'story-initialized',
  'sam-alive',
  'gap-hint',
  'hangar-radio',
  'hangar-cast',
  'hangar-dialogue-done',
  'cure-handed',
  'mega-reveal-seen',
  'mega-reveal-active',
  'arena-equipped',
  'gate-spent',
  'delivery-notified',
  'epilogue-rosa',
  'epilogue-sam',
  'l10-gate-checkpoint',
  'l10-convoy-checkpoint',
  'l10-hospital-checkpoint',
  'l10-overpass-mega',
  'l10-final-call',
  'finale-beats-ready',
  'legacy-finale',
  'power-lost',
  'breaker-1-tripped',
  'breaker-2-tripped',
  'breaker-1-reset',
  'breaker-2-reset',
  'mega-arrived',
  'cure-cable-cut',
  'twist-bravo',
  'twist-reaction',
  ...Array.from({ length: 10 }, (_, i) => `l10-finale-beat-${i}`),
  ...cureWeaponPickups.map(p => `found-${p.id}`),
];
/** The hangar issues one weapon for each combat role. */
export const cureHangarWeapons = [
  'weapon.machete',
  'weapon.handgun',
  'weapon.shotgun',
  'weapon.assault-rifle',
  'weapon.hunting-rifle',
  'weapon.nail-gun',
  'weapon.flamethrower',
  'weapon.rocket-launcher',
  'weapon.molotov',
  'weapon.pipe-bomb',
];
/** Optional anchors let region lanes land independently. Missing anchors cannot complete spatial objectives. */
export function levelTenMission(resolve: (name: string) => Anchor | undefined): MissionDef {
  const anchors = cureMissionAnchors(resolve);
  const def: MissionDef = {
    id: 'L10',
    briefing: dialogue['L10.briefing'],
    anchors,
    gates: {},
    items: ['cure-canister', 'corgi-toy'],
    states: [...cureStates, 'anchor-unavailable'],
    counters: [...cureCounters],
    checkpoints: [...cureCheckpoints],
    steps: [],
    finish: ['credits'],
    onStart: [
      { kind: 'state', key: 'compact-route', value: true },
      { kind: 'state', key: 'short-approach', value: true },
      { kind: 'checkpoint', id: 'cure-crash' },
    ],
    onComplete: [],
  };
  const kit = cureStepKit(def, anchors);
  cureDeliverySteps(kit);
  cureFinaleSteps(def, kit);
  def.guaranteedWeapons = cureGuaranteedWeapons(anchors);
  return def;
}

/** Every route find by its step, handed over once she is past it; the hangar armory issues its set with the cure. */
export function cureGuaranteedWeapons(anchors: Record<string, Anchor>): GuaranteedWeapon[] {
  return [
    ...cureWeaponPickups.map(find => ({
      action: find.action,
      by: find.by,
      ...(anchors[find.anchor] ? { pastX: anchors[find.anchor].x + cureFindPassedM } : {}),
      line: `L10.found-${find.id}`,
    })),
    ...cureHangarWeapons.map(action => ({ action, by: 'cure' })),
  ];
}

/** The crash anchor (required) and every optional region anchor that resolves. */
function cureMissionAnchors(resolve: (name: string) => Anchor | undefined): Record<string, Anchor> {
  const crash = resolve('cure-crash');
  if (!crash) throw new Error('Missing mission anchor: cure-crash');
  const anchors: Record<string, Anchor> = { 'cure-crash': crash };
  for (const name of cureAnchorNames) {
    const at = resolve(name);
    if (at) anchors[name] = at;
  }
  if (anchors['cure-console']) {
    anchors['cure-mega'] = { ...anchors['cure-console'] };
    // The solid rear corners of the cabinet stop a diagonal approach 2.3 m
    // from the marker. Reach the control from either side of the panel.
    anchors['cure-console'] = { ...anchors['cure-console'], radius: 2.5 };
  }
  for (const name of ['epilogue-survivors', 'epilogue-walk', 'epilogue-camera-target']) {
    const at = resolve(name);
    if (at) anchors[name] = at;
  }
  // The final existing approach lane is a bounded collapse tableau, outside the release disc.
  const arrival = resolve('dispersal-horizon');
  if (arrival) anchors['epilogue-approach'] = arrival;
  return anchors;
}

/** Step builders: `step` chains each objective after the previous one; `spatial` falls back to an unreachable state without its anchor. */
function cureStepKit(def: MissionDef, anchors: Record<string, Anchor>) {
  const step = (
    id: string,
    text: string,
    name: string,
    complete: Trigger,
    actions: ScriptAction[] = [],
    type: ObjectiveDef['type'] = 'custom',
  ) => {
    const previous = def.steps.at(-1);
    def.steps.push({
      id,
      text,
      type,
      anchor: anchors[name] ? name : 'cure-crash',
      waypoint: !!anchors[name],
      start: previous ? { kind: 'objectives', ids: [previous.id], mode: 'all' } : { kind: 'start' },
      complete,
      fail: [],
      onComplete: actions,
    });
  };
  const spatial = (name: string, interact = false): Trigger =>
    anchors[name]
      ? interact
        ? { kind: 'interact', anchor: name, seconds: 0.6 }
        : { kind: 'volume', anchor: name, edge: 'inside' }
      : { kind: 'state', key: 'anchor-unavailable', equals: true };
  const flag = (key: string): Trigger => ({ kind: 'state', key, equals: true });
  return { step, spatial, flag };
}

/** From the river crash through the farms, the restricted zone and the research hangar to the dispersal complex. */
function cureDeliverySteps({ step, spatial, flag }: ReturnType<typeof cureStepKit>): void {
  // Arrival is explicit; grants and checkpoint capture share one tick-end transaction.
  step('crash', 'Get away from the river', 'river-exit', spatial('river-exit'));
  step('farmstead', 'Find a way through the farms', 'cure-military', spatial('cure-military'), [], 'reach');
  step('restricted-zone', 'Get through the restricted zone', 'r4-r5-seam', spatial('r4-r5-seam'), [], 'reach');
  step(
    'research-hangar',
    'Enter the hangar',
    'cure-research-entry',
    spatial('cure-research-entry'),
    [{ kind: 'checkpoint', id: 'cure-research-entry' }],
    'reach',
  );
  step('research', 'Enter the hangar', 'cure-terminal', flag('hangar-dialogue-done'), [
    { kind: 'state', key: 'terminal-read', value: true },
  ]);
  step(
    'cure',
    'Bring the cure to the dispersal complex',
    'cure-canister',
    // Voss hands it to her; nobody has to fetch it.
    flag('cure-handed'),
    [
      { kind: 'grant', item: 'cure-canister' },
      { kind: 'state', key: 'cure-carried', value: true },
      { kind: 'arsenal', add: cureHangarWeapons, remove: ['weapon.bat', 'weapon.army-mg'] },
      { kind: 'checkpoint', id: 'cure-research' },
    ],
    'collect',
  );
  step(
    'research-exit',
    'Bring the cure to the dispersal complex',
    'cure-research',
    spatial('cure-research'),
    [{ kind: 'checkpoint', id: 'cure-research' }],
    'reach',
  );
  step(
    'delivery-corridor',
    'Bring the cure to the dispersal complex',
    'cure-corridor',
    spatial('cure-corridor'),
    [{ kind: 'checkpoint', id: 'cure-corridor' }],
    'reach',
  );
  step(
    'dispersal-complex',
    'Bring the cure to the dispersal complex',
    'cure-complex',
    spatial('cure-complex'),
    [{ kind: 'checkpoint', id: 'cure-complex' }],
    'reach',
  );
}

/** Install, hold the console, kill the Mega Alpha, release, epilogue and credits. */
function cureFinaleSteps(def: MissionDef, { step, spatial, flag }: ReturnType<typeof cureStepKit>): void {
  step(
    'install',
    'Install the cure',
    'cure-install',
    { kind: 'all', triggers: [flag('cure-carried'), spatial('cure-install', true)] },
    [
      { kind: 'state', key: 'cure-installed', value: true },
      { kind: 'state', key: 'cure-carried', value: false },
      { kind: 'checkpoint', id: 'cure-disperse-ready' },
    ],
    'interact',
  );
  step('hold', 'Hold the console', 'cure-console', {
    kind: 'all',
    triggers: [flag('charge-active'), { kind: 'count', key: 'charge-ticks', atLeast: 3600 }, flag('charge-ready'), flag('cure-installed')],
  });
  step('mega', 'Kill the Mega Alpha', 'cure-mega', flag('mega-dead'));
  // The real-position minimap dot tracks the boss; it has no objective waypoint.
  def.steps.at(-1)!.waypoint = false;
  step('release', 'Release the cure', 'cure-console', flag('cure-released'), [], 'interact');
  step('epilogue', 'Release the cure', 'cure-console', flag('epilogue-finished'));
  step('credits', 'Minor Incident', 'cure-console', flag('credits-finished'));
  def.steps.slice(-2).forEach(s => {
    s.waypoint = false;
  });
}
