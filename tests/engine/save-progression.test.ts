import { isLevelId } from '../../src/sim/level/levelRegistry';
import { levelIds, levelsAfter, nextLevel, type LevelId } from '../../src/sim/level/level';
import { l10PursuitOf } from '../../src/levels/L10/services';
// Save, load, Continue and the level handovers: one code path carries the courier's arsenal, upgrades and
// world state through all ten levels. A regression here costs players their weapons (P1 10-20: "I lost the shotgun").
import { readdirSync, readFileSync } from 'node:fs';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { expect, test, vi } from 'vitest';
import { epilogueSurvivorLines } from '../../src/data/epilogueSurvivors';
import { action, catalog } from '../../src/data/actions/catalog';
import { l2WeaponPickup } from '../../src/levels/L2/data';
import { l3WeaponPickup } from '../../src/levels/L3/data';
import { l4 } from '../../src/levels/L4/data';
import { l5WeaponPickup } from '../../src/levels/L5/data';
import { l7Rocket } from '../../src/levels/L7/data';
import { level7Preset } from '../../src/levels/L7/preset';
import { level8Preset } from '../../src/levels/L8/preset';
import { transactArsenal } from '../../src/sim/progression/arsenal';
import { emptyInput } from '../../src/core/InputFrame';
import { Loadout } from '../../src/sim/combat/Loadout';
import {
  beginRewards,
  arrivingSurvivors,
  debugCampaign,
  finishRewards,
  isForwardCompletion,
  gearTier,
  newCampaign,
  pickUpgrades,
  preset,
  resetCampaignStoryForReplay,
  revealCards,
  startCampaign,
  type CampaignSave,
} from '../../src/sim/progression/Campaign';
import { campaignLoadout, restoreSelectedAction } from '../../src/sim/progression/apply';
import { completeCampaignLevel } from '../../src/sim/progression/carryover';
import { recordL8Transport } from '../../src/levels/L8/transport';
import { migrateL8Seam } from '../../src/levels/L8/saveRecord';
import { commitCrossingHandover } from '../../src/levels/L9/crossingHandover';
import { decodeSave, encodeSave, migrate, SaveStore, validTransport, validateSave } from '../../src/sim/progression/Save';
import { migrateCureResume } from '../../src/levels/L10/cureSave';

test('infection cleared campaign position uses the persisted-number codec', () => {
  const save = newCampaign();
  save.world = { infectionCleared: { level: 'L10', releasedAt: 12, epilogueSeen: true } };
  const stored = JSON.parse(encodeSave(save));
  expect(stored.world.infectionCleared.level).toBe(10);
  const result = decodeSave(JSON.stringify(stored));
  expect(result.status).toBe('ok');
  if (result.status === 'ok') expect(result.save.world?.infectionCleared?.level).toBe('L10');
});
import { levelPackage } from '../../src/sim/level/levelRegistry';
import { l1Of } from '../../src/levels/L1/access';
import { debugFlagEnabled } from '../../src/ui/debugFlag';
import { loadLevel } from '../../tools/sim-runner/load';
import { readFixture } from '../../tools/qa/fixture-io';
import { cureHangarWeapons, levelTenMission } from '../../src/levels/L10/mission';
import { surrenderHeavyWeapons } from '../../src/levels/L8/L8Gate';
import { weaponKey } from '../../src/data/weaponKeys';
import { overlapsBuilding, overlapsPaving, overlapsRoad } from '../../src/content/districts/validate';
import { cureEvacuationLane } from '../../src/levels/L10/vignettes';
import { cureEncounterSlots, cureEncounterSpot, cureEncounters, curePaceEncounters } from '../../src/levels/L10/encounters';
import { l9Of } from '../../src/levels/L9/access';
import { l8Of } from '../../src/levels/L8/access';
import { l10EncountersOf } from '../../src/levels/L10/services';
import { l10Of } from '../../src/levels/L10/access';
import { testInternals as l10Internals } from '../../src/levels/L10/LevelTenEncounters';

const result = { time: 1, kills: 0, knockdowns: 0, damage: 0, deaths: 0, rescued: 0, optionalObjectives: [] };
function legacyL10PaceCheckpointsMigrate(): void {
  for (const [x, expected] of [
    [2900, 'cure-research'],
    [3100, 'l10-quarantine-gate'],
    [3300, 'l10-convoy-7'],
    [3600, 'l10-field-hospital'],
    [3800, 'cure-complex'],
  ] as const) {
    const snapshot = { state: { checkpoint: 'cure-pace-12', states: {}, counters: {} }, entities: [{ id: 1, transform: { x, z: 0 } }] };
    const migrated = migrateCureResume({ current: structuredClone(snapshot), checkpoint: structuredClone(snapshot) }) as {
      current: typeof snapshot;
      checkpoint: typeof snapshot;
    };
    expect(migrated.current.state.checkpoint, `saved at x=${x}`).toBe(expected);
    expect(migrated.checkpoint.state.checkpoint, `retry at x=${x}`).toBe(expected);
    expect((migrated.current.state.states as Record<string, boolean>)['l10-overpass-mega']).toBe(x >= 3320);
    expect((migrated.checkpoint.state.states as Record<string, boolean>)['l10-overpass-mega']).toBe(x >= 3320);
  }
  for (const x of [3319, 3320, 3379]) {
    const snapshot = { state: { checkpoint: 'l10-convoy-7', states: {}, counters: {} }, entities: [{ id: 1, transform: { x, z: 95 } }] };
    const migrated = migrateCureResume({ current: snapshot, checkpoint: snapshot }) as { current: typeof snapshot };
    expect((migrated.current.state.states as Record<string, boolean>)['l10-overpass-mega']).toBe(x >= 3320);
  }
  const modern = {
    state: { checkpoint: 'l10-convoy-7', states: { 'l10-overpass-mega': false }, counters: {} },
    entities: [{ id: 1, transform: { x: 3340, z: 95 } }],
  };
  const retained = migrateCureResume({ current: modern, checkpoint: modern }) as { current: typeof modern };
  expect(retained.current.state.states['l10-overpass-mega']).toBe(false);
}
/** The slice of a world that completeCampaignLevel reads: the player's two racks and the selected action. */
const fakeWorld = (racks: CampaignSave['racks'], selectedAction = 'weapon.handgun') =>
  ({
    systems: {
      missions: null,
      progression: null,
      combat: null,
      player: null,
      vehicles: null,
      districts: null,
      infected: null,
      npcs: null,
      interactables: null,
      hazards: null,
      props: null,
      chunks: null,
      weather: null,
      megaPursuit: null,
      aftermath: null,
      toys: null,
      lightPower: null,
      pickups: null,
      explosions: null,
      mountedGun: null,
      destruction: null,
      barricades: null,
    },
    entities: {
      get: (id: number) =>
        id === 1
          ? {
              weapons: {
                selectedSide: racks.RIGHT.includes(selectedAction) ? 'RIGHT' : 'LEFT',
                LEFT: { index: racks.LEFT.indexOf(selectedAction), rack: racks.LEFT.map(id => ({ id })) },
                RIGHT: { index: racks.RIGHT.indexOf(selectedAction), rack: racks.RIGHT.map(id => ({ id })) },
              },
            }
          : undefined,
      iterate: () => [][Symbol.iterator](),
    },
  }) as never;
const resume = (save: CampaignSave, level: LevelId) => {
  const l = campaignLoadout(save, level);
  return new Loadout(l.LEFT, l.RIGHT, undefined, l.size);
};

test('replaying L6 after L7 preserves the survivor group arriving at L8', () => {
  const campaign = newCampaign();
  const l7Group = [
    { id: 700, kind: 'civilian', archetype: 'npc.survivor', transform: { x: 0, y: 0, z: 0, yaw: 0 }, health: { current: 10, max: 10 } },
  ] as unknown as import('../../src/sim/world/types').EntitySnapshot[];
  const l6ReplayGroup = [{ ...l7Group[0], id: 600 }];
  const result = (escapedSurvivors: typeof l7Group) => ({
    time: 1,
    kills: 0,
    knockdowns: 0,
    damage: 0,
    deaths: 0,
    rescued: 1,
    optionalObjectives: [],
    escapedSurvivors,
  });
  campaign.completedThrough = 'L6';
  completeCampaignLevel(campaign, 'L7', result(l7Group) as never, fakeWorld(campaign.racks));
  completeCampaignLevel(campaign, 'L6', result(l6ReplayGroup) as never, fakeWorld(campaign.racks));
  expect(arrivingSurvivors(campaign)).toEqual(l7Group);
  expect(level8Preset(campaign).arrivingGroup?.survivors).toEqual(l7Group);
});

test('replaying the final level after completion is not forward completion', () => {
  const campaign = newCampaign();
  campaign.completedThrough = 'L10';
  campaign.unlockedLevel = 'L10';
  const retained = { from: 'L9' as const, survivors: [{ id: 909 }] as never[] };
  campaign.arrivingGroup = structuredClone(retained);
  expect(isForwardCompletion(campaign, 'L10')).toBe(false);
  completeCampaignLevel(
    campaign,
    'L10',
    {
      time: 1,
      kills: 0,
      knockdowns: 0,
      damage: 0,
      deaths: 0,
      rescued: 0,
      optionalObjectives: [],
      escapedSurvivors: [{ id: 1010 }],
    } as never,
    fakeWorld(campaign.racks),
  );
  expect(campaign.completedThrough).toBe('L10');
  expect(campaign.arrivingGroup).toEqual(retained);
});

test('v3 save migration collapses legacy survivor fields to the group for its completed boundary', () => {
  const fixture = JSON.parse(
    readFileSync(new URL('../fixtures/campaign-handover/round18-survivor-handover-v3.json', import.meta.url), 'utf8'),
  );
  const migrated = migrate(fixture) as Record<string, unknown>;
  expect(migrated.arrivingGroup).toEqual({ from: 'L7', survivors: [{ id: 700 }] });
  expect(migrated).not.toHaveProperty('l6EscapedSurvivors');
  expect(migrated).not.toHaveProperty('l7EscapedSurvivors');
  expect(migrated).not.toHaveProperty('l8EscapedSurvivors');
  const legacyUnlock = migrate({
    ...JSON.parse(encodeSave(preset('L7-default'))),
    version: 3,
    completedLevels: 6,
    unlockedLevel: 6,
  }) as CampaignSave;
  expect(legacyUnlock.unlockedLevel).toBe('L7');
});

test.each([
  { completedLevels: 6, from: 'L6' },
  { completedLevels: 8, from: 'L8' },
  { completedLevels: 9, from: 'L9' },
  { completedLevels: 10, from: 'L10' },
])('v3 fixture migration folds shared handedOverSurvivors at completed level $completedLevels', ({ completedLevels, from }) => {
  const survivors = [{ id: 700 + completedLevels }];
  const fixture = {
    ...JSON.parse(encodeSave(preset('L7-default'))),
    completedLevels,
    unlockedLevel: completedLevels + 1,
    handedOverSurvivors: survivors,
  };
  const migrated = migrate(fixture) as Record<string, unknown>;
  expect(migrated.arrivingGroup).toEqual({ from, survivors });
  expect(migrated).not.toHaveProperty('handedOverSurvivors');
});

test('v3 fixture migration preserves a current arriving group over a stale L7 field', () => {
  const current = { from: 'L8', survivors: [{ id: 808 }] };
  const migrated = migrate({
    ...JSON.parse(encodeSave(preset('L8-default'))),
    completedLevels: 7,
    arrivingGroup: current,
    l7EscapedSurvivors: [{ id: 707 }],
  }) as Record<string, unknown>;
  expect(migrated.arrivingGroup).toEqual(current);
  expect(migrated).not.toHaveProperty('l7EscapedSurvivors');
});

test('legacy completed-six resume migration applies the L7 save codec before resume handling', () => {
  const fixture = { ...JSON.parse(encodeSave(newCampaign())), completedLevels: 6, unlockedLevel: 6, levelResume: { current: {} } };
  const codec = vi.spyOn(levelPackage('L7')!.campaign.saveRecord!, 'migrate');
  const migrated = migrate(fixture) as CampaignSave;
  expect(migrated.unlockedLevel).toBe('L7');
  expect(codec).toHaveBeenCalled();
  codec.mockRestore();
  // Only L10 currently owns a resume codec; its resumable predicate claims this legacy record.
  expect(migrated.levelResume?.level).toBe('L10');
});

test.each(['L9', 'L10'] as const)(
  'debug starts of L7 and L8 from a save completed through %s remain writable and preserve the incoming group',
  completedId => {
    const saved = preset('L10-default');
    saved.completedThrough = completedId;
    saved.unlockedLevel = nextLevel(saved.completedThrough) ?? saved.completedThrough;
    const arrivingGroup = {
      from: 'L8',
      survivors: [
        {
          id: 700,
          kind: 'civilian',
          archetype: 'npc.survivor',
          transform: { x: 0, y: 0, z: 0, yaw: 0 },
          health: { current: 10, max: 10 },
          civilian: {},
          appearance: { asset: 'npc.survivor' },
        },
      ],
    } as CampaignSave['arrivingGroup'];
    saved.arrivingGroup = structuredClone(arrivingGroup);
    saved.crossingHandover = { shelteredPassengers: [{ id: 900 }] } as never;
    for (const level of ['L7', 'L8'] as const) {
      const started = debugCampaign(level, saved);
      expect(started.arrivingGroup).toEqual(arrivingGroup);
      expect(validateSave(started)).toBe(true);
      expect(new SaveStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }).write(started)).toBe(true);
    }
  },
);

test('L9 crossing contribution is not stored as the arriving group', () => {
  const previous = newCampaign();
  previous.completedThrough = 'L9';
  previous.unlockedLevel = 'L10';
  previous.arrivingGroup = {
    from: 'L8',
    survivors: [
      {
        id: 700,
        kind: 'civilian',
        transform: { x: 0, y: 0, z: 0, yaw: 0 },
        health: { current: 10, max: 10 },
        civilian: {},
        appearance: { asset: 'npc.survivor' },
      },
    ] as never[],
  };
  previous.crossingHandover = { shelteredPassengers: [{ id: 900 }] } as never;
  const started = debugCampaign('L7', previous);
  expect(started.arrivingGroup).toEqual(previous.arrivingGroup);
  expect(arrivingSurvivors(previous)).toEqual(previous.arrivingGroup?.survivors);
});

test('L1–L10 starts clamp progressed saves and fresh handovers to story weapons, keeping eligible carry-over and selection', async () => {
  legacyL10PaceCheckpointsMigrate();
  const hangarSave = preset('L10-default');
  hangarSave.ownedActions.push('weapon.bat', 'weapon.army-mg', 'weapon.flashbang', 'weapon.grenade');
  hangarSave.racks.LEFT.push('weapon.bat');
  hangarSave.racks.RIGHT.push('weapon.grenade', 'weapon.army-mg', 'weapon.flashbang');
  const combat = {
    rackCapacity: 32,
    runner: { loadout: new Loadout(['weapon.fire-axe'], ['weapon.fire-axe']) },
    setLoadout(left: string[], right: string[]) {
      this.runner.loadout = new Loadout(left, right, undefined, 32);
    },
  };
  const hangarWorld = {
    scenario: 'L10',
    level: levelPackage('L10'),
    systems: {
      progression: {
        campaign: hangarSave,
        arsenal: { apply: (add: string[], remove: string[]) => transactArsenal(hangarWorld as never, add, remove) },
      },
      combat,
    },
    events: { emit: (event: { type: string; actionId?: string }) => arsenalEvents.push(event) },
    tick: 0,
  };
  const arsenalEvents: { type: string; actionId?: string }[] = [];
  const newlyOwned = cureHangarWeapons.filter(id => !hangarSave.ownedActions.includes(id));
  hangarWorld.systems.progression.arsenal.apply(cureHangarWeapons, ['weapon.bat', 'weapon.army-mg', 'weapon.flashbang']);
  // Each newly acquired weapon announces itself (HUD/audio pickup feedback); already-owned ones stay silent.
  expect(newlyOwned.length).toBeGreaterThan(0);
  expect(arsenalEvents.filter(e => e.type === 'pickup.collected').map(e => e.actionId)).toEqual(newlyOwned);
  expect(
    combat.runner.loadout
      .activeEntries()
      .map(entry => entry.id)
      .sort(),
  ).toEqual([...cureHangarWeapons].sort());
  expect(hangarSave.ownedActions).toContain('ability.corgi-lure');

  // The public pause overlay accepts both query spellings used in production reports.
  expect(['1', 'true'].map(value => debugFlagEnabled(new URLSearchParams(`debug=${value}`)))).toEqual([true, true]);
  expect(['', '0', 'false'].map(value => debugFlagEnabled(new URLSearchParams(`debug=${value}`)))).toEqual([false, false, false]);
  expect(debugFlagEnabled(new URLSearchParams())).toBe(false);
  const finished = preset('L10-default');
  finished.completedThrough = 'L10';
  finished.world = { infectionCleared: { level: 'L10', releasedAt: 123, epilogueSeen: true } };
  finished.levelResume = { current: {} } as CampaignSave['levelResume'];
  finished.l9Crash = {} as NonNullable<CampaignSave['l9Crash']>;
  resetCampaignStoryForReplay(finished);
  expect(finished.world?.infectionCleared).toBeUndefined();
  expect(finished.levelResume).toBeUndefined();
  expect(finished.l9Crash).toBeUndefined();
  expect(finished.completedThrough).toBe('L10');
  const bat = 'weapon.bat',
    axe = 'weapon.fire-axe',
    handgun = 'weapon.handgun',
    mg = 'weapon.army-mg',
    shotgun = 'weapon.shotgun',
    rifle = 'weapon.assault-rifle',
    rocket = 'weapon.rocket-launcher';
  // Expected story boundaries are independent of the production pickup declarations below.
  // PO 2026-11-25: a weapon found once stays in every later start rack (rocket only L7/L8; L10 empty by story).
  const expectedByLevel = {
    L1: [],
    L2: [bat],
    L3: [bat, axe],
    L4: [axe, handgun],
    L5: [axe, handgun, mg],
    L6: [axe, handgun, mg, shotgun],
    L7: [axe, handgun, mg, shotgun, rifle],
    L8: [axe, handgun, mg, shotgun, rifle, rocket],
    L9: [axe, handgun, mg, shotgun, rifle],
    L10: [],
  } satisfies Record<LevelId, string[]>;
  const expectedSidesByLevel = {
    L1: { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] },
    L2: { LEFT: [bat], RIGHT: ['weapon.kick'] },
    L3: { LEFT: [bat, axe], RIGHT: ['weapon.kick'] },
    L4: { LEFT: [axe], RIGHT: [handgun] },
    L5: { LEFT: [axe], RIGHT: [handgun, mg] },
    L6: { LEFT: [axe], RIGHT: [handgun, mg, shotgun] },
    L7: { LEFT: [axe], RIGHT: [handgun, mg, shotgun, rifle] },
    L8: { LEFT: [axe], RIGHT: [handgun, mg, shotgun, rifle, rocket] },
    L9: { LEFT: [axe], RIGHT: [handgun, mg, shotgun, rifle] },
    L10: { LEFT: ['weapon.fists'], RIGHT: ['weapon.kick'] },
  } satisfies Record<LevelId, { LEFT: string[]; RIGHT: string[] }>;
  const pickups: Partial<Record<LevelId, string[]>> = {
    L1: [bat],
    L2: [l2WeaponPickup],
    L3: [l3WeaponPickup],
    L4: [l4.machineGun.id],
    L5: [l5WeaponPickup],
    L7: [rifle, l7Rocket.action],
  }; // L5 dropped rifles are survivor-only (PO 11-26)
  const weapons = (racks: CampaignSave['racks']) =>
    [
      ...new Set(
        [...racks.LEFT, ...racks.RIGHT].filter(id => !['weapon.fists', 'weapon.kick'].includes(id) && catalog[id].category !== 'ability'),
      ),
    ].sort();
  const fresh = newCampaign();
  for (const levelId of levelIds) {
    if (!isLevelId(levelId)) continue;
    const progressed = preset('L10-default');
    progressed.completedThrough = 'L10';
    progressed.racks = { LEFT: [bat, axe, 'weapon.pistol', 'weapon.knife'], RIGHT: [rocket, rifle, shotgun, mg, handgun, 'weapon.smg'] };
    progressed.ownedActions = [
      ...new Set([
        ...progressed.ownedActions,
        ...Object.keys(catalog).filter(id => id.startsWith('weapon.') && id !== 'weapon.rotary-minigun'),
        ...progressed.racks.LEFT,
        ...progressed.racks.RIGHT,
      ]),
    ];
    progressed.selectedAction = handgun;
    expect(validateSave(progressed), `${levelId} finished-L10 fixture`).toBe(true);
    const checkpoint = structuredClone(startCampaign(levelId!));
    checkpoint.racks = { LEFT: [axe, bat, 'weapon.knife'], RIGHT: [rocket, rifle, shotgun, mg, handgun, 'weapon.smg'] };
    checkpoint.ownedActions = [...new Set([...checkpoint.ownedActions, ...checkpoint.racks.LEFT, ...checkpoint.racks.RIGHT])];
    checkpoint.selectedAction = handgun;
    expect(validateSave(checkpoint), `${levelId} mid-level checkpoint fixture`).toBe(true);
    let boundary = campaignLoadout(fresh, levelId!);
    for (const save of [progressed, fresh, checkpoint]) {
      const decoded = decodeSave(encodeSave(save));
      expect(decoded.status, `${levelId} save reload`).toBe('ok');
      const loadout = campaignLoadout(save, levelId!);
      expect(weapons(loadout), `${levelId} ${save === fresh ? 'fresh handover' : 'finished L10 save'}`).toEqual(
        [...expectedByLevel[levelId]].sort(),
      );
      const actualSides = {
        LEFT: loadout.LEFT.filter(id => catalog[id].category !== 'ability'),
        RIGHT: loadout.RIGHT.filter(id => catalog[id].category !== 'ability'),
      };
      const openingSides = levelId === 'L8' ? { LEFT: [axe], RIGHT: [handgun, mg, shotgun, rifle, rocket] } : expectedSidesByLevel[levelId];
      expect(actualSides, `${levelId} authored rack order for each save`).toEqual(openingSides);
      const live = new Loadout(loadout.LEFT, loadout.RIGHT, undefined, loadout.size),
        selected = restoreSelectedAction(live, save);
      if (save.selectedAction && [...loadout.LEFT, ...loadout.RIGHT].includes(save.selectedAction))
        expect(selected, `${levelId} carry selection`).toBe(save.selectedAction);
      expect(live.current(live.state.selectedSide).id).toBe(selected);
      if (save === fresh) {
        boundary = loadout;
        fresh.selectedAction = selected;
      }
    }
    if (levelId === 'L10') break;
    // Finish a fresh run having collected this level's authored pickups, through the real handover/save function.
    const holding = {
      LEFT: boundary.LEFT.filter(id => id !== 'weapon.fists' && catalog[id].category !== 'ability'),
      RIGHT: boundary.RIGHT.filter(id => catalog[id].category !== 'ability'),
    };
    for (const id of pickups[levelId] ?? []) {
      const side = catalog[id].category === 'melee' ? 'LEFT' : 'RIGHT';
      if (!holding[side].includes(id)) holding[side].push(id);
      if (!fresh.ownedActions.includes(id)) fresh.ownedActions.push(id);
    }
    const selected = pickups[levelId]?.at(-1) ?? fresh.selectedAction;
    if (levelId === 'L9') {
      const held = new Loadout(holding.LEFT, holding.RIGHT, undefined, 6).state;
      const world = {
        entities: {
          get: () => ({ weapons: held, health: { current: 100, max: 100 }, transform: { x: 0, y: 0.7, z: 0, yaw: 0 } }),
          iterate: () => [][Symbol.iterator](),
        },
        systems: {
          missions: { controller: { id: 'L9', level: { state: { finished: true, preCrashDurability: 0 } } } },
          combat: { projectiles: [], setLoadout: vi.fn() },
          progression: { pickups: [], campaign: fresh },
        },
      };
      completeCampaignLevel(fresh, 'L9', result, world as never);
    } else completeCampaignLevel(fresh, levelId!, result, fakeWorld(holding, selected));
    expect(validateSave(fresh), `${levelId} handover save`).toBe(true);
  }
  // Each saved state gets the same authored list, and the L8 gate takes only the rocket.
  const l8 = preset('L8-default'),
    l8Start = campaignLoadout(l8, 'L8');
  expect(
    [...l8Start.LEFT, ...l8Start.RIGHT].filter(id => id.startsWith('weapon.') && !['weapon.fists', 'weapon.kick'].includes(id)).sort(),
  ).toEqual([axe, handgun, mg, shotgun, rifle, rocket].sort());
  const finishedL6 = preset('L10-default');
  finishedL6.completedThrough = 'L10';
  finishedL6.ownedActions = [
    ...new Set([
      ...finishedL6.ownedActions,
      ...Object.keys(catalog).filter(id => id.startsWith('weapon.') && id !== 'weapon.rotary-minigun'),
    ]),
  ];
  finishedL6.racks = { LEFT: [bat, axe], RIGHT: [rocket, rifle, shotgun, mg, handgun] };
  finishedL6.selectedAction = rocket;
  const replay = await loadLevel('L6', 1, finishedL6, 0, { quality: 'low' });
  try {
    const actual = replay.systems.combat!.runner.loadout.state;
    expect(actual.LEFT.rack.map(slot => slot.id)).toEqual([axe]);
    expect(actual.RIGHT.rack.map(slot => slot.id)).toEqual([handgun, mg, shotgun]);
    expect(actual.RIGHT.rack[actual.RIGHT.index].id).toBe(handgun);
  } finally {
    replay.dispose();
  }
  const { Game } = await import('../../src/game/Game');
  // Native checkpoint sweep shares this campaign progression regression's case budget.
  for (const levelId of levelIds) {
    if (!isLevelId(levelId)) continue;
    const save = startCampaign(levelId!);
    const world = await loadLevel(levelId, 1, save, 0, { quality: 'low' });
    try {
      const checkpointWeapons = world.systems.combat!.runner.loadout.state;
      expect(
        {
          LEFT: checkpointWeapons.LEFT.rack.map(slot => slot.id).filter(id => catalog[id].category !== 'ability'),
          RIGHT: checkpointWeapons.RIGHT.rack.map(slot => slot.id).filter(id => catalog[id].category !== 'ability'),
        },
        `${levelId} actual initialized rack`,
      ).toEqual(expectedSidesByLevel[levelId]);
      const defaultSelected =
        expectedSidesByLevel[levelId].RIGHT.find(id => id !== 'weapon.kick') ??
        expectedSidesByLevel[levelId].LEFT.filter(id => id !== 'weapon.fists').sort((a, b) => action(b).tier - action(a).tier)[0] ??
        'weapon.fists';
      expect(save.selectedAction, `${levelId} authored selected weapon`).toBe(defaultSelected);
      expect(world.systems.combat!.runner.loadout.current(checkpointWeapons.selectedSide).id, `${levelId} live selected weapon`).toBe(
        defaultSelected,
      );
      const checkpoints = world.systems.missions!.def.checkpoints;
      for (const checkpoint of checkpoints) {
        world.systems.missions!.checkpoint(checkpoint);
        const candidate = structuredClone(save);
        if (levelId === 'L9') candidate.l9Crash = l9Of(world.systems.missions!)!.save();
        if (levelId === 'L10') candidate.levelResume = { ...world.systems.missions!.saveResume(true), level: 'L10', cameraZoom: 1 };
        expect(validateSave(candidate), `${levelId} checkpoint ${checkpoint}`).toBe(true);
        const context = {
          campaign: structuredClone(save),
          appliedCampaign: null,
          world,
          loading: false,
          view: { view: { getState: () => ({ targetZoom: 1 }) } },
          saves: { write: (value: CampaignSave) => validateSave(value) },
        };
        context.appliedCampaign = context.campaign as never;
        expect(Game.prototype.saveCampaign.call(context as never), `${levelId} actual saveCampaign at ${checkpoint}`).toBe(true);
      }
      if (levelId === 'L9') {
        const l9 = l9Of(world.systems.missions!)!;
        const living = l9.save();
        world.systems.player!.damage(100000, world.tick, true);
        const dead = structuredClone(save);
        dead.l9Crash = l9.save();
        expect(dead.l9Crash.player.health.current).toBe(0);
        expect(validateSave(dead), 'death interval must not be persisted as a living crash resume').toBe(false);
        dead.l9Crash = living;
        dead.settings.quality = 'low';
        expect(validateSave(dead), 'settings can retain the previous living resume during death').toBe(true);
        const context = {
          campaign: dead,
          appliedCampaign: dead,
          world,
          loading: false,
          saves: { write: (value: CampaignSave) => validateSave(value) },
        };
        expect(Game.prototype.saveCampaign.call(context as never), 'actual settings save during death retains living resume').toBe(true);
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        context.saves.write = () => {
          throw new Error('storage unavailable');
        };
        expect(Game.prototype.saveCampaign.call(context as never), 'save failure returns without interrupting gameplay').toBe(false);
        expect(log).toHaveBeenCalled();
        log.mockClear();
        context.saves.write = () => false;
        expect(Game.prototype.saveCampaign.call(context as never), 'storage rejection also remains nonfatal').toBe(false);
        expect(log).toHaveBeenCalled();
        log.mockRestore();

        world.entities.get(1)!.health.current = living.player.health.current;
        for (const phase of [
          'driving',
          'approach',
          'fall',
          'impact',
          'dazed',
          'rise',
          'mega-exit',
          'mega-roar',
          'mega-leap',
          'done',
        ] as const) {
          l9.state.phase = phase;
          l9.state.finished = phase === 'done';
          const car = world.entities.get(l9.state.carId)!;
          if (!['driving', 'approach', 'fall'].includes(phase)) {
            car.vehicle!.damage = 'exploded';
            car.vehicle!.driver = null;
          } else {
            car.vehicle!.damage = 'normal';
            car.vehicle!.driver = 1;
          }
          const candidate = structuredClone(save);
          candidate.l9Crash = l9.save();
          expect(validateSave(candidate), `L9 phase ${phase}`).toBe(true);
        }
      }
    } finally {
      world.dispose();
    }
  }
  await checkCheckpointRacks();
});

/** Checkpoint restore keeps the rack reached at L8 and L10, including authored arsenal changes. */
async function checkCheckpointRacks() {
  const ids = (world: Awaited<ReturnType<typeof loadLevel>>) => ({
    LEFT: world.systems.combat!.runner.loadout.state.LEFT.rack.map(slot => slot.id),
    RIGHT: world.systems.combat!.runner.loadout.state.RIGHT.rack.map(slot => slot.id),
  });
  const l8Save = preset('L8-default');
  const l8 = await loadLevel('L8', 1, l8Save, 0, { quality: 'low' });
  try {
    const opening = {
      LEFT: ['weapon.fire-axe'],
      RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun', 'weapon.assault-rifle', 'weapon.rocket-launcher'],
    };
    expect(ids(l8), 'the L8 opening keeps the authored launcher until the gate surrender').toEqual(opening);
    surrenderHeavyWeapons(l8, l8.systems.missions!);
    l8.systems.missions!.checkpoint('sanctuary');
    const expected = { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun', 'weapon.assault-rifle'] };
    expect(ids(l8)).toEqual(expected);
    l8.systems.combat!.setLoadout(['weapon.bat'], ['weapon.rocket-launcher']);
    l8.systems.missions!.restore('sanctuary');
    expect(ids(l8)).toEqual(expected);
    expect(l8.systems.progression!.campaign!.racks).toEqual(expected);
    // PO 2026-12-15 ("both should be fully reactivated"): a death in an arena restarts it with every animal at full health;
    // other checkpoints restore the animal whole as well.
    const gorilla = l8.entities.get(l8Of(l8.systems.missions!)!.state.arenas.find(a => a.id === 'gorilla')!.ids[0])!,
      full = gorilla.health.current;
    l8.systems.missions!.checkpoint('arena-gorilla');
    gorilla.health.current = 37;
    l8.systems.missions!.restore('arena-gorilla');
    expect(l8.entities.get(gorilla.id)!.health.current, 'the gorilla retry starts at full health').toBe(gorilla.health.max);
    l8.entities.get(gorilla.id)!.health.current = 12;
    l8.systems.missions!.restore('sanctuary');
    expect(l8.entities.get(gorilla.id)!.health.current, 'an earlier checkpoint restores the whole animal').toBe(full);
    // Every arena (zebra herd here): one wounded, one killed: both come back at full health.
    const zebras = l8Of(l8.systems.missions!)!
      .state.arenas.find(a => a.id === 'zebra')!
      .ids.map(id => l8.entities.get(id)!);
    l8.systems.missions!.checkpoint('arena-zebra');
    zebras[1].health.current = 9;
    zebras[2].health.current = 0;
    l8.systems.missions!.restore('arena-zebra');
    expect(
      zebras.map(z => l8.entities.get(z.id)!.health.current),
      'the zebra retry restores the whole herd',
    ).toEqual(zebras.map(z => l8.entities.get(z.id)!.health.max));
  } finally {
    l8.dispose();
  }

  const l10Save = preset('L10-default');
  const l10 = await loadLevel('L10', 1, l10Save, 0, { quality: 'low' });
  try {
    const expectedBase = { LEFT: ['weapon.fists', 'weapon.machete'], RIGHT: ['weapon.kick'] };
    l10.systems.progression!.arsenal.apply(['weapon.machete'], []);
    const field = l10.systems.hazards!.fieldFire!,
      cell = field.cells[0];
    expect(cell).toBeDefined();
    const roadDistrict = l10.systems.districts!.districts.find(d => d.layout.roads.edges.some(e => e.points.length > 1))!;
    const road = roadDistrict.layout.roads.edges.find(e => e.points.length > 1)!;
    const roadPoint = { x: road.points[0][0] + roadDistrict.origin[0], z: road.points[0][1] + roadDistrict.origin[1] };
    expect(l10.systems.hazards!.ignitePatch(roadPoint, 0.65, 5)).toBeNull();
    const cure = l10.systems.districts!.districts.find(d => d.id === 'D-CURE')!;
    const evacuation = cureEvacuationLane(cure.decay.placements);
    expect(evacuation.length).toBeGreaterThan(0);
    const polygon = evacuation[0].polygon;
    const evacuationPoint = {
      x: polygon.reduce((n, p) => n + p[0], 0) / polygon.length + cure.origin[0],
      z: polygon.reduce((n, p) => n + p[1], 0) / polygon.length + cure.origin[1],
    };
    expect(l10.systems.hazards!.ignitePatch(evacuationPoint, 0.65, 5)).toBeNull();
    for (const district of l10.systems.districts!.districts)
      for (const c of field.cells.filter(c => c.id.startsWith(`${district.id}/`))) {
        const x = c.x - district.origin[0],
          z = c.z - district.origin[1];
        const halfX = c.halfX ?? 5,
          halfZ = c.halfZ ?? 5;
        expect(overlapsRoad(district.layout, { min: [x - halfX, 0, z - halfZ], max: [x + halfX, 0, z + halfZ] }), c.id).toBe(false);
        expect(overlapsPaving(district.layout, { min: [x - halfX, 0, z - halfZ], max: [x + halfX, 0, z + halfZ] }), c.id).toBe(false);
        expect(overlapsBuilding(district.layout, { min: [x - halfX, 0, z - halfZ], max: [x + halfX, 0, z + halfZ] }), c.id).toBe(false);
      }
    field.ignite(cell, l10.tick);
    field.update(l10.tick + 420);
    const vegetation = l10.systems.hazards!.vegetationFire!,
      tree = vegetation.objects[0];
    expect(tree).toBeDefined();
    l10.systems.hazards!.ignitePatch(tree, 0.65, 5);
    expect(tree.state).toBe('burning');
    vegetation.update(l10.tick + 600);
    l10.systems.missions!.checkpoint('cure-crash');
    l10.systems.progression!.campaign!.levelResume = { ...l10.systems.missions!.saveResume(true), level: 'L10' };
    expect(validateSave(l10.systems.progression!.campaign!), 'burned ground checkpoint remains a valid campaign save').toBe(true);
    const savedFire = decodeSave(encodeSave(l10.systems.progression!.campaign!));
    expect(savedFire.status).toBe('ok');
    if (savedFire.status === 'ok')
      expect(savedFire.save.levelResume?.checkpoint.fieldFire?.find(c => c.id === cell.id)?.state).toBe('scorched');
    cell.state = 'intact';
    tree.state = 'intact';
    l10.systems.combat!.setLoadout(['weapon.fire-axe'], ['weapon.rocket-launcher']);
    l10.systems.missions!.state.states['l10-overpass-mega'] = true;
    l10.systems.missions!.restore('cure-crash');
    expect(l10.systems.missions!.state.states['l10-overpass-mega'], 'a retry before the overpass does not replay the beat').toBe(true);
    expect(cell.state).toBe('scorched');
    expect(tree.state).toBe('charred');
    expect(ids(l10)).toEqual(expectedBase);
    expect(l10.systems.progression!.campaign!.racks).toEqual(expectedBase);

    l10.systems.progression!.arsenal.apply(cureHangarWeapons, ['weapon.bat', 'weapon.army-mg', 'weapon.flashbang']);
    l10.systems.missions!.checkpoint('cure-research');
    const expectedHangar = {
      LEFT: ['weapon.fists', 'weapon.machete'],
      RIGHT: [
        'weapon.handgun',
        'weapon.shotgun',
        'weapon.assault-rifle',
        'weapon.hunting-rifle',
        'weapon.nail-gun',
        'weapon.flamethrower',
        'weapon.rocket-launcher',
        'weapon.molotov',
        'weapon.pipe-bomb',
      ],
    };
    // The fists/kick fallback is removed when a melee weapon is granted, as in the live L10 arsenal transaction.
    expectedHangar.LEFT = ['weapon.machete'];
    expect(ids(l10)).toEqual(expectedHangar);
    l10.systems.combat!.setLoadout(['weapon.fire-axe'], ['weapon.bat']);
    l10.systems.missions!.restore('cure-research');
    expect(ids(l10)).toEqual(expectedHangar);
    expect(l10.systems.progression!.campaign!.racks).toEqual(expectedHangar);
    const megaId = l10PursuitOf(l10)!.introduce({ x: 620, z: 0 });
    const checkpointHp = l10PursuitOf(l10)!.entity()!.health.current;
    l10.systems.missions!.checkpoint('cure-disperse-ready');
    l10.entities.get(megaId)!.health.current = 0;
    l10PursuitOf(l10)!.state.mode = 'dead';
    l10.systems.missions!.restore('cure-disperse-ready');
    expect(l10PursuitOf(l10)!.state.mode, 'a later Mega kill is rolled back to the arena checkpoint').not.toBe('dead');
    expect(l10PursuitOf(l10)!.entity()!.health.current).toBe(checkpointHp);
    const group = curePaceEncounters.find(g => g.id === 'setpiece-quarantine-gate')!;
    const slots = cureEncounterSlots(group),
      ledger = l10EncountersOf(l10)!.state.spawned;
    const defender = l10.entities.get(l10.systems.infected!.spawn('infected.runner', { x: 620, z: 0 }))!;
    const player = l10.entities.get(1)!;
    player.transform.x = 3031;
    for (const slot of slots.slice(0, -1)) ledger[`${slot.key}:0`] = defender.id;
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['l10-gate-checkpoint'], 'unadmitted wave prevents checkpoint').toBe(false);
    ledger[`${slots.at(-1)!.key}:0`] = defender.id;
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['l10-gate-checkpoint'], 'standing defender prevents checkpoint').toBe(false);
    defender.health.current = 0;
    defender.infected!.recoverAt = l10.tick + 600;
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['l10-gate-checkpoint'], 'unadmitted corridor line prevents checkpoint').toBe(false);
    const line = cureEncounters.find(g => g.id === 'corridor-line')!;
    for (const slot of cureEncounterSlots(line)) ledger[`${slot.key}:0`] = defender.id;
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['l10-gate-checkpoint'], 'downed cohort permits checkpoint').toBe(true);
    expect(defender.infected!.recoverAt, 'checkpoint does not remove recovery').toBe(l10.tick + 600);
    player.transform.x = 2707;
    const resident = vi.spyOn(l10.systems.chunks!, 'resident').mockReturnValue(true);
    const navClear = vi.spyOn(l10.systems.infected!.nav, 'clear').mockReturnValue(false);
    const navCell = vi.spyOn(l10.systems.infected!.nav, 'cell').mockReturnValue(0);
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['hangar-cast'], 'cast waits for navigation').toBe(false);
    expect(l10.systems.missions!.state.actors['hangar-voss']).toBeUndefined();
    navClear.mockReturnValue(true);
    l10Of(l10.systems.missions!)!.story.update();
    expect(l10.systems.missions!.state.states['hangar-cast']).toBe(true);
    expect(l10.entities.get(l10.systems.missions!.state.actors['hangar-voss'])).toBeDefined();
    navCell.mockRestore();
    navClear.mockRestore();
    resident.mockRestore();
    const closedGate = l10.systems.interactables!.spawn('gate', { x: 3010, z: 95 }, { halfX: 0.2, halfZ: 40, radius: 2 });
    const openGate = l10.systems.interactables!.spawn('gate', { x: 3260, z: 95 }, { halfX: 0.2, halfZ: 40, radius: 2 });
    const collapseGate = l10.systems.interactables!.spawn('gate', { x: 3390, z: 95 }, { halfX: 0.2, halfZ: 17, radius: 2 });
    for (const id of [closedGate, openGate, collapseGate]) l10.entities.get(id)!.archetype = 'device.l10-roadblock';
    l10.entities.get(openGate)!.interactable!.open = true;
    l10.systems.interactables!.unblock(openGate);
    l10EncountersOf(l10)!.state.roadblockGates = {
      'setpiece-quarantine-gate': closedGate,
      'setpiece-burning-convoy': openGate,
      'setpiece-dark-underpass': collapseGate,
    };
    l10.systems.missions!.checkpoint('cure-research');
    const resume = l10.systems.missions!.saveResume();
    const fresh = await loadLevel('L10', 1, l10Save, 0, { quality: 'low' });
    try {
      fresh.systems.missions!.loadResume(resume);
      expect(fresh.entities.get(closedGate)?.interactable?.open, 'closed roadblock survives cold resume').toBe(false);
      expect(
        fresh.systems.interactables!.walls.some(w => w.entityId === closedGate),
        'closed roadblock collider is rebuilt',
      ).toBe(true);
      expect(
        fresh.systems.interactables!.walls.find(w => w.entityId === collapseGate)?.halfZ,
        'cold resume blocks the district width',
      ).toBe(396);
      expect(fresh.entities.get(openGate)?.interactable?.open, 'opened roadblock survives cold resume').toBe(true);
      expect(
        fresh.systems.interactables!.walls.some(w => w.entityId === openGate),
        'opened roadblock leaves a gap',
      ).toBe(false);
      Object.assign(fresh.entities.get(1)!.transform, { x: 3011, z: 135 });
      fresh.systems.interactables!.update(emptyInput());
      expect(fresh.systems.interactables!.activeId, 'a cold-resumed roadblock is reached along its face, 40 m from its centre').toBe(
        closedGate,
      );
    } finally {
      fresh.dispose();
    }
    // L4 cold resume (Continue / playtest checkpoint): a fresh load seats her on the bus (story lock = no HUD, no input); the restored
    // state has her off the bus, so the lock must be gone.
    const l4Save = preset('L4-default'),
      l4 = await loadLevel('L4', 1, l4Save, 0, { quality: 'low' });
    try {
      l4.systems.missions!.state.l4!.seated = false;
      l4.storyLock = null;
      l4.systems.missions!.checkpoint('line-1');
      const l4Resume = l4.systems.missions!.saveResume(),
        l4Fresh = await loadLevel('L4', 1, l4Save, 0, { quality: 'low' });
      try {
        expect(l4Fresh.storyLock, 'a fresh L4 load starts on the bus').not.toBeNull();
        l4Fresh.systems.missions!.loadResume(l4Resume);
        expect(l4Fresh.storyLock, 'L4 cold resume off the bus keeps no story lock (HUD hidden, input dead)').toBeNull();
      } finally {
        l4Fresh.dispose();
      }
    } finally {
      l4.dispose();
    }
  } finally {
    l10.dispose();
  }
}

test('L1 cold resume in the middle of a story beat keeps the derived story lock', async () => {
  const l1 = await loadLevel('L1', 1, undefined, 0, { quality: 'low' });
  try {
    l1Of(l1.systems.missions)!.story.start('garage', 1);
    expect(l1.storyLock, 'a running beat holds the input').not.toBeNull();
    l1.systems.missions!.checkpoint(l1.systems.missions!.def.checkpoints[0]);
    const l1Resume = l1.systems.missions!.saveResume(),
      l1Fresh = await loadLevel('L1', 1, undefined, 0, { quality: 'low' });
    try {
      expect(l1Fresh.storyLock, 'a fresh L1 load has no beat').toBeNull();
      l1Fresh.systems.missions!.loadResume(l1Resume);
      expect(l1Fresh.systems.missions!.state.l1!.beat?.id).toBe('garage');
      expect(l1Fresh.storyLock, 'L1 cold resume mid-beat keeps the story lock').not.toBeNull();
    } finally {
      l1Fresh.dispose();
    }
  } finally {
    l1.dispose();
  }
});

test('selection fallback: lost or empty weapons fall back to the best usable owned weapon, never an empty finite gun', () => {
  const oldLure = preset('L3-default');
  oldLure.selectedAction = 'ability.corgi-lure';
  const oldLoadout = new Loadout(['weapon.fire-axe'], ['ability.corgi-lure', 'weapon.handgun']);
  oldLure.ownedActions.push('weapon.handgun');
  expect(restoreSelectedAction(oldLoadout, oldLure)).toBe('weapon.handgun');
  const lost = preset('L8-default');
  lost.selectedAction = 'weapon.shotgun';
  lost.ownedActions = lost.ownedActions.filter(id => id !== 'weapon.shotgun');
  lost.racks.RIGHT = lost.racks.RIGHT.filter(id => id !== 'weapon.shotgun');
  const r = resume(lost, 'L9');
  restoreSelectedAction(r, lost);
  expect(r.current(r.state.selectedSide).id).toBe('weapon.shotgun'); // PO 2026-11-25: L9's story rack gives the shotgun back; the launcher is gone after L8

  const save = newCampaign();
  save.ownedActions.push('weapon.bat', 'weapon.fire-axe', 'weapon.pistol', 'weapon.smg');
  const loadout = new Loadout(['weapon.bat', 'weapon.fire-axe'], ['weapon.pistol', 'weapon.smg']);
  expect(restoreSelectedAction(loadout, save)).toBe('weapon.pistol');
  loadout.state.RIGHT.rack[0].magazine = 0;
  expect(restoreSelectedAction(loadout, save)).toBe('weapon.smg');
  loadout.state.RIGHT.rack[1].magazine = 0;
  expect(restoreSelectedAction(loadout, save)).toBe('weapon.fire-axe');
  save.ownedActions = save.ownedActions.filter(id => id !== 'weapon.fire-axe');
  expect(restoreSelectedAction(loadout, save)).toBe('weapon.bat');
  expect(loadout.state.LEFT.swapUntil).toBe(0);
  expect(loadout.state.RIGHT.swapUntil).toBe(0);

  // A finite MG carried in empty is skipped; the real bottomless campaign MG stays usable at zero counters.
  const mg = preset('L5-default');
  mg.selectedAction = 'weapon.army-mg';
  mg.ownedActions.push('weapon.pipe-bomb');
  const finite = new Loadout(['weapon.fire-axe'], ['weapon.army-mg', 'weapon.handgun', 'weapon.pipe-bomb'], id =>
    id === 'weapon.army-mg' ? { ...action(id), magazine: 6, reloadTime: 1 } : action(id),
  );
  finite.state.RIGHT.rack[0].magazine = 0;
  finite.state.RIGHT.rack[2].charges = 0;
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  expect(restoreSelectedAction(finite, mg)).toBe('weapon.handgun');
  const bottomless = new Loadout(mg.racks.LEFT, mg.racks.RIGHT);
  expect(restoreSelectedAction(bottomless, mg)).toBe('weapon.army-mg');
});

test('bare hands are innate and hidden while carrying melee; L8 keeps the launcher until the gate breach', async () => {
  const save = preset('L8-default');
  expect([...save.racks.LEFT, ...save.racks.RIGHT]).not.toContain('weapon.fists');
  const live = campaignLoadout(save, 'L8'),
    input = new Loadout(live.LEFT, live.RIGHT, undefined, live.size);
  expect(live.LEFT).toEqual(['weapon.fire-axe']);
  input.input({ ...emptyInput(), selectedWeaponKey: 1 }, 1);
  expect(input.current(input.state.selectedSide).id).toBe('weapon.fire-axe');
  save.selectedAction = 'weapon.fists';
  expect(restoreSelectedAction(resume(save, 'L8'), save)).toBe('weapon.rocket-launcher');
  // PO 2026-11-10: the launcher arrives at L8 but the gate soldier collects it; L9 never offers it, even to an older save still carrying it.
  const rocket = 'weapon.rocket-launcher',
    stale = preset('L8-default');
  expect(campaignLoadout(stale, 'L8').RIGHT).toContain(rocket);
  expect(campaignLoadout(stale, 'L9').RIGHT).not.toContain(rocket);
  stale.selectedAction = rocket;
  stale.completedThrough = 'L7';
  completeCampaignLevel(stale, 'L8', result, fakeWorld(stale.racks, rocket));
  expect([...stale.racks.LEFT, ...stale.racks.RIGHT, ...stale.ownedActions, stale.selectedAction]).not.toContain(rocket);
  expect(validateSave(stale)).toBe(true);
  expect(decodeSave(encodeSave(stale)).status).toBe('ok');
  expect([...preset('L9-default').racks.RIGHT, ...preset('L9-default').ownedActions]).not.toContain(rocket);
  expect(cureHangarWeapons).toContain(rocket);
  const world = await loadLevel('L8', 1, preset('L8-default'), 0, { quality: 'low' }),
    lines: string[] = [];
  try {
    expect(world.entities.get(1)!.weapons!.RIGHT.rack.map(s => s.id)).toContain(rocket);
    expect(world.systems.missions!.state.subtitle?.id).not.toBe('L8.gate-soldier');
    world.events.on('dialogue.line', event => {
      if (event.type === 'dialogue.line') lines.push(event.id);
    });
    for (let i = 0; i < 25 * 60; i++) world.update();
    expect(world.entities.get(1)!.weapons!.RIGHT.rack.map(s => s.id)).not.toContain(rocket);
    expect(
      [...world.entities.get(1)!.weapons!.LEFT.rack, ...world.entities.get(1)!.weapons!.RIGHT.rack]
        .map(s => s.id)
        .filter(id => !['weapon.fists', 'weapon.kick'].includes(id))
        .sort(),
    ).toEqual(['weapon.fire-axe', 'weapon.handgun', 'weapon.army-mg', 'weapon.shotgun', 'weapon.assault-rifle'].sort());
    expect(world.systems.progression!.campaign!.ownedActions).not.toContain(rocket);
    expect(lines).toContain('L8.gate-soldier');
    expect(lines).toContain('L8.gate-toast');
  } finally {
    world.dispose?.();
  }
});

test('save decoding: presets round-trip, v0 migrates, corrupt/unknown data and storage errors fail safely', () => {
  const oldWeapons = {
    ...JSON.parse(encodeSave(newCampaign())),
    version: 1,
    racks: { LEFT: ['weapon.fire-axe'], RIGHT: ['weapon.nail-gun', 'weapon.army-mg', 'weapon.flashbang'] },
    ownedActions: [
      'weapon.fists',
      'weapon.kick',
      'weapon.fire-axe',
      'weapon.handgun',
      'weapon.nail-gun',
      'weapon.army-mg',
      'weapon.flashbang',
    ],
    selectedAction: 'weapon.flashbang',
  };
  const migratedWeapons = decodeSave(JSON.stringify(oldWeapons));
  expect(migratedWeapons.status).toBe('ok');
  if (migratedWeapons.status === 'ok') {
    const loadout = new Loadout(migratedWeapons.save.racks.LEFT, migratedWeapons.save.racks.RIGHT);
    expect(restoreSelectedAction(loadout, migratedWeapons.save)).toBe('weapon.molotov');
    expect(migratedWeapons.save.ownedActions).not.toContain('weapon.flashbang');
    expect(migratedWeapons.save.racks.RIGHT).toContain('weapon.molotov');
    expect(weaponKey('weapon.nail-gun')).toBe(7);
    expect(weaponKey('weapon.army-mg')).toBe(4);
  }
  for (const levelId of ['L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L10'] as const) {
    const level = levelId;
    const save = preset(`${levelId}-default`);
    if (levelId === 'L6') {
      expect(save.ownedActions).toContain('weapon.shotgun');
      expect(campaignLoadout(save, 'L6').RIGHT, 'default L6 retains the actual L5 shotgun handover').toContain('weapon.shotgun');
    }
    expect(validateSave(save), `${levelId}`).toBe(true);
    expect(decodeSave(encodeSave(save)), `${levelId}`).toEqual({ status: 'ok', save });
    const stored = JSON.parse(encodeSave(save)) as CampaignSave;
    const legacy = { ...stored, settings: { ...stored.settings, controlMode: 'obsolete-value' } };
    const decodedLegacy = decodeSave(JSON.stringify(legacy));
    expect(decodedLegacy.status, `${levelId} legacy control setting`).toBe('ok');
    if (decodedLegacy.status === 'ok') expect(decodedLegacy.save.settings).not.toHaveProperty('controlMode');
    expect(save.unlockedLevel, `${levelId}`).toBe(level);
  }
  const save = preset('L5-default');
  const storedSave = JSON.parse(encodeSave(save)) as CampaignSave;
  const { unlockedLevel, ...rest } = storedSave;
  expect(decodeSave(JSON.stringify({ ...rest, version: 0, level: unlockedLevel }))).toEqual({ status: 'ok', save });
  const completedSix = JSON.parse(encodeSave(preset('L7-default'))) as CampaignSave;
  const migratedSix = decodeSave(JSON.stringify({ ...completedSix, version: 3, unlockedLevel: 6 }));
  expect(migratedSix.status).toBe('ok');
  if (migratedSix.status === 'ok') expect(migratedSix.save.unlockedLevel).toBe('L7');
  for (const data of [
    '{',
    'null',
    '[]',
    JSON.stringify({ ...save, version: 99 }),
    JSON.stringify({ ...save, ownedActions: [...save.ownedActions, 'toString'] }),
    JSON.stringify({ ...save, upgrades: ['unknown'] }),
    JSON.stringify({ ...save, racks: { LEFT: ['unknown'], RIGHT: [] } }),
  ])
    expect(decodeSave(data).status, data.slice(0, 40)).not.toBe('ok');
  const broken = new SaveStore({
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('quota');
    },
    removeItem() {
      throw new Error('blocked');
    },
  });
  expect(broken.load().status).toBe('error');
  expect(broken.write(save)).toBe(false);
  expect(broken.clear()).toBe(false);
  const entries = new Map<string, string>();
  const store = new SaveStore({
    getItem: k => entries.get(k) ?? null,
    setItem: (k, v) => {
      entries.set(k, v);
    },
    removeItem: k => {
      entries.delete(k);
    },
  });
  expect(store.write(save)).toBe(true);
  expect(store.load()).toEqual({ status: 'ok', save });
  expect(encodeSave(save)).toBe(JSON.stringify(JSON.parse(encodeSave(save))));
  const large = preset('L10-default');
  large.usage['weapon.rotary-minigun'] = 204;
  expect(validateSave(large), 'mounted gun usage is known without granting a carried weapon').toBe(true);
  expect(large.ownedActions).not.toContain('weapon.rotary-minigun');
  expect(validateSave({ ...large, usage: { 'weapon.unknown-mounted-gun': 1 } })).toBe(false);
  large.results = {
    L9: { ...result, optionalObjectives: Array.from({ length: 1024 }, (_, i) => `${i}:${'cure 雪 🧟\u0000'.repeat(32)}`) },
  };
  expect(validateSave(large)).toBe(true);
  const encoded = encodeSave(large);
  expect(JSON.stringify(large).length).toBeGreaterThan(65536);
  expect(encoded.length).toBeLessThan(65536);
  expect(decodeSave(encoded)).toEqual({ status: 'ok', save: large });
  expect(store.write(large)).toBe(true);
  expect(store.load()).toEqual({ status: 'ok', save: large });
  expect(decodeSave(encoded.slice(0, -20)).status).toBe('error');

  // s178 (PO 2026-11-19): the difficulty persists with the campaign save; absent (older saves) means simple,
  // unknown values are rejected, a debug level-list start keeps it (level-select rule) and applyCampaign
  // copies it onto the live world at every level boundary.
  const fresh = newCampaign('female', 1);
  expect(validateSave(fresh), 'a save without the field (pre-s178) stays valid').toBe(true);
  const decodedFresh = decodeSave(encodeSave(fresh));
  expect(decodedFresh.status).toBe('ok');
  if (decodedFresh.status === 'ok') expect(decodedFresh.save.difficulty).toBeUndefined();
  const hard: CampaignSave = { ...fresh, difficulty: 'hard' };
  expect(validateSave(hard)).toBe(true);
  expect(decodeSave(encodeSave(hard))).toEqual({ status: 'ok', save: hard });
  expect(validateSave({ ...fresh, difficulty: 'nightmare' as never })).toBe(false);
  expect(decodeSave(encodeSave({ ...fresh, difficulty: 'nightmare' as never })).status).toBe('error');
  expect(debugCampaign('L3', hard).difficulty, 'a debug level-list start keeps the difficulty').toBe('hard');
  expect(debugCampaign('L3', fresh).difficulty).toBeUndefined();

  const cure = preset('L10-default'),
    definition = levelTenMission(() => ({ x: 0, z: 0, radius: 2 }));
  const checkpoint = {
    tick: 1,
    combatSequence: 0,
    arsenal: { ownedActions: cure.ownedActions, racks: cure.racks },
    state: {
      id: 'L10',
      phase: 'playing',
      checkpoint: 'cure-crash',
      actors: {},
      gates: {},
      items: [],
      volumes: [],
      completedObjectives: [],
      steps: Object.fromEntries(definition.steps.map(s => [s.id, { status: 'pending', started: 0, interaction: 0, events: {} }])),
      states: Object.fromEntries(definition.states.map(s => [s, false])),
      counters: Object.fromEntries(definition.counters.map(s => [s, 0])),
      stats: { ...result, optionalObjectives: large.results!.L9!.optionalObjectives },
    },
    entities: [
      {
        id: 1,
        transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
        health: { current: 40, max: 40 },
        survivor: { checkpoint: { x: 0, z: 0 } },
        weapons: { LEFT: { rack: cure.racks.LEFT.map(id => ({ id })) }, RIGHT: { rack: cure.racks.RIGHT.map(id => ({ id })) } },
      },
    ],
  } as unknown as NonNullable<CampaignSave['levelResume']>['current'];
  cure.levelResume = { level: 'L10', current: checkpoint, checkpoint: structuredClone(checkpoint), cameraZoom: 1 };
  expect(validateSave(cure)).toBe(true);
  expect(store.write(cure)).toBe(true);
  const compact = entries.get('minor-incident.campaign')!;
  expect(compact.startsWith('minor-incident.checkpoint1:')).toBe(true);
  const { levelResume, ...campaign } = cure;
  const { current, checkpoint: retry, ...view } = levelResume!;
  const storedCampaign = JSON.parse(encodeSave(campaign as CampaignSave));
  expect(compact).toBe(`minor-incident.checkpoint1:[${JSON.stringify(storedCampaign)},${JSON.stringify(view)},${JSON.stringify(current)}]`);
  expect(retry).toEqual(current);
  expect(store.load()).toEqual({ status: 'ok', save: cure });
  // A checkpoint event can export one detached snapshot as both records.
  // Storage must preserve the same bytes and decode independent retry data.
  cure.levelResume!.checkpoint = cure.levelResume!.current;
  expect(store.write(cure)).toBe(true);
  expect(entries.get('minor-incident.campaign')).toBe(compact);
  cure.levelResume!.checkpoint = structuredClone(cure.levelResume!.current);
  const restored = store.load();
  if (restored.status !== 'ok') throw new Error('Checkpoint did not load');
  restored.save.levelResume!.current.entities[0].health.current--;
  expect(restored.save.levelResume!.checkpoint.entities[0].health.current).toBe(40);
  expect(decodeSave(compact.slice(0, -5)).status).toBe('error');
  expect(decodeSave('minor-incident.checkpoint1:[null,{},{}]').status).toBe('error');
  const limited = new SaveStore({
    getItem: k => entries.get(k) ?? null,
    removeItem: k => {
      entries.delete(k);
    },
    setItem: (k, v) => {
      if (v.startsWith('minor-incident.checkpoint1:')) throw new Error('quota');
      entries.set(k, v);
    },
  });
  expect(limited.write(cure)).toBe(true);
  expect(entries.get('minor-incident.campaign')!.startsWith('minor-incident.gzip1:')).toBe(true);
  expect(limited.load()).toEqual({ status: 'ok', save: cure });
  cure.levelResume!.current.entities[0].health.current--;
  expect(store.write(cure)).toBe(true);
  expect(entries.get('minor-incident.campaign')!.startsWith('minor-incident.gzip1:')).toBe(true);
  expect(store.load()).toEqual({ status: 'ok', save: cure });

  // r28: saves written by the PROD builds (b59 = 2741447, b60 = 1938e59a) at every level. Players must never lose a campaign
  // because a mission was reworked: level-select saves and L9 crash records decode as written; an L10 resume record that
  // no longer matches the mission definition (b59 steps) is dropped, keeping gear and progress, never the whole save.
  const dir = new URL('../fixtures/saves/compat/', import.meta.url);
  const metroBytes = readFileSync(new URL('../fixtures/saves/metro-handover.json', import.meta.url), 'utf8');
  const metroLoaded = decodeSave(metroBytes);
  expect(metroLoaded.status).toBe('ok');
  if (metroLoaded.status === 'ok') {
    expect(metroLoaded.save.shelterEntry).toBeDefined();
    expect(metroLoaded.save.survivors).toHaveLength(5);
    expect(metroLoaded.save.stationOccupants).toHaveLength(24);
    expect(metroLoaded.save.rescuedSurvivors).toHaveLength(5);
    expect(metroLoaded.save.results?.L5).not.toHaveProperty('stationOccupants');
    expect(metroLoaded.save.results?.L5).not.toHaveProperty('rescuedSurvivors');
    const metro = metroLoaded.save;
    expect(validateSave({ ...metro, shelterEntry: { ...metro.shelterEntry!, x: Infinity } })).toBe(false);
    expect(validateSave({ ...metro, stationOccupants: metro.stationOccupants!.slice(0, 19) })).toBe(false);
    expect(validateSave({ ...metro, stationOccupants: [...metro.stationOccupants!, metro.stationOccupants![0]] })).toBe(false);
    expect(validateSave({ ...metro, survivors: ['unknown'] })).toBe(false);
    expect(validateSave({ ...metro, survivors: ['dale'] })).toBe(false);
    expect(validateSave({ ...metro, rescuedSurvivors: [...metro.rescuedSurvivors!, metro.rescuedSurvivors![0]] })).toBe(false);
    expect(validateSave({ ...metro, rescuedSurvivors: [{ ...metro.rescuedSurvivors![0], id: metro.stationOccupants![0].id }] })).toBe(
      false,
    );
    const savedCompanion = { ...metro.rescuedSurvivors![2], companion: { state: 'follow' } };
    const oldSnapshots = decodeSave(
      JSON.stringify({
        ...metro,
        results: {
          L5: {
            time: 12,
            kills: 1,
            knockdowns: 0,
            damage: 0,
            deaths: 0,
            rescued: 5,
            optionalObjectives: [],
            survivors: metro.survivors,
            stationOccupants: metro.stationOccupants,
            rescuedSurvivors: metro.rescuedSurvivors,
          },
          L6: {
            time: 13,
            kills: 2,
            knockdowns: 0,
            damage: 0,
            deaths: 0,
            rescued: 2,
            optionalObjectives: [],
            survivors: ['dale'],
            escapedSurvivors: [metro.rescuedSurvivors![0]],
          },
          L7: {
            time: 14,
            kills: 3,
            knockdowns: 0,
            damage: 0,
            deaths: 0,
            rescued: 1,
            optionalObjectives: [],
            escapedSurvivors: [metro.rescuedSurvivors![1]],
            companion: savedCompanion,
          },
          L8: {
            time: 15,
            kills: 4,
            knockdowns: 0,
            damage: 0,
            deaths: 0,
            rescued: 1,
            optionalObjectives: [],
            survivors: ['mia'],
            escapedSurvivors: [metro.rescuedSurvivors![3]],
          },
        },
      }),
    );
    expect(oldSnapshots.status).toBe('ok');
    if (oldSnapshots.status === 'ok') {
      expect(oldSnapshots.save.results?.L5).not.toHaveProperty('stationOccupants');
      expect(oldSnapshots.save.results?.L6).not.toHaveProperty('escapedSurvivors');
      expect(oldSnapshots.save.results?.L6).not.toHaveProperty('survivors');
      expect(oldSnapshots.save.results?.L7).not.toHaveProperty('companion');
      expect(oldSnapshots.save.results?.L8).not.toHaveProperty('survivors');
      expect(oldSnapshots.save).not.toHaveProperty('l6EscapedSurvivors');
      expect(oldSnapshots.save).not.toHaveProperty('l7EscapedSurvivors');
      expect(oldSnapshots.save).not.toHaveProperty('l8EscapedSurvivors');
      expect(oldSnapshots.save.l7Companion).toEqual(savedCompanion);
    }
    const transfer = structuredClone(metro);
    const escaped = [metro.rescuedSurvivors![0], metro.rescuedSurvivors![1]];
    completeCampaignLevel(
      transfer,
      'L5',
      {
        ...result,
        survivors: transfer.survivors,
        stationOccupants: transfer.stationOccupants,
        rescuedSurvivors: transfer.rescuedSurvivors,
      } as never,
      fakeWorld(transfer.racks),
    );
    expect(transfer.results?.L5).not.toHaveProperty('stationOccupants');
    expect(transfer.stationOccupants).toEqual(metro.stationOccupants);
    completeCampaignLevel(transfer, 'L6', { ...result, rescued: 2, escapedSurvivors: escaped } as never, fakeWorld(transfer.racks));
    expect(transfer.results?.L6).not.toHaveProperty('escapedSurvivors');
    expect(level7Preset(transfer).arrivingGroup?.survivors).toEqual(escaped);
    completeCampaignLevel(
      transfer,
      'L7',
      { ...result, rescued: 2, survivors: ['dale', 'rosa'], escapedSurvivors: escaped, companion: metro.rescuedSurvivors![2] } as never,
      fakeWorld(transfer.racks),
    );
    expect(transfer.results?.L7).not.toHaveProperty('companion');
    expect(level8Preset(transfer).arrivingGroup?.survivors).toEqual(escaped);
    expect(level8Preset(transfer).l7Companion).toEqual(metro.rescuedSurvivors![2]);
    completeCampaignLevel(transfer, 'L8', { ...result, rescued: 2, escapedSurvivors: escaped } as never, fakeWorld(transfer.racks));
    expect(transfer.results?.L8).not.toHaveProperty('escapedSurvivors');
    expect(transfer.arrivingGroup?.survivors).toEqual(escaped);
    const stored = encodeSave(metroLoaded.save);
    const restored = decodeSave(stored);
    expect(restored.status).toBe('ok');
    if (restored.status === 'ok') expect(encodeSave(restored.save)).toBe(stored);
  }
  // This committed v2 campaign needs only the version migration; all other bytes survive.
  const qaCampaign = readFixture('tests/fixtures/saves/qa/l8-before-lion.json.br').campaign;
  const qaBytes = JSON.stringify(qaCampaign);
  const qaLoaded = decodeSave(qaBytes);
  expect(qaLoaded.status).toBe('ok');
  if (qaLoaded.status === 'ok') expect(encodeSave(qaLoaded.save)).toBe(qaBytes.replace('"version":2', '"version":3'));
  const read = (name: string) => gunzipSync(readFileSync(new URL(name, dir))).toString();
  const expand = (text: string) => {
    const s = JSON.parse(text);
    const resume = s.levelResume ?? s.cureResume;
    if (resume?.checkpoint === '$same') resume.checkpoint = structuredClone(resume.current);
    return JSON.stringify(s);
  };
  for (const tag of ['b59', 'b60']) {
    const campaign = JSON.parse(readFileSync(new URL(`${tag}-campaign.json`, dir), 'utf8')) as Record<string, string>;
    const metro = decodeSave(campaign.L5);
    expect(metro.status, `${tag} L5 metro save`).toBe('ok');
    if (metro.status === 'ok') {
      const firstSave = encodeSave(metro.save);
      const reloaded = decodeSave(firstSave);
      expect(reloaded.status, `${tag} L5 reload`).toBe('ok');
      if (reloaded.status === 'ok') expect(encodeSave(reloaded.save)).toBe(firstSave);
    }
    for (const levelId of levelsAfter('L1')) {
      const level = levelId;
      const r = decodeSave(campaign[`${levelId}`]);
      expect(r.status, `${tag} ${levelId}`).toBe('ok');
      expect(r.status === 'ok' && r.save.unlockedLevel).toBe(level);
    }
    const crash = decodeSave(read(`${tag}-l9-crash-driving.json.gz`));
    expect(crash.status, `${tag} l9 crash`).toBe('ok');
    expect(crash.status === 'ok' && !!crash.save.l9Crash && !crash.dropped).toBe(true);
  }
  const l10 = (name: string) => decodeSave(expand(read(name)));
  for (const name of ['b59-l10-01-cure-crash', 'b59-l10-06-cure-research']) {
    const r = l10(`${name}.json.gz`);
    expect(r.status, name).toBe('ok');
    expect(r.status === 'ok' && r.dropped, name).toEqual(['levelResume']);
    expect(
      r.status === 'ok' &&
        r.save.crossingHandover &&
        r.save.unlockedLevel === 'L10' &&
        r.save.ownedActions.includes('weapon.fire-axe') &&
        r.save.levelResume === undefined,
      name,
    ).toBeTruthy();
  }
  for (const name of ['b60-l10-01-cure-crash', 'b60-l10-27-cure-disperse-ready']) {
    const r = l10(`${name}.json.gz`);
    expect(r.status, name).toBe('ok');
    expect(r.status === 'ok' && !r.dropped && !!r.save.levelResume, name).toBe(true);
  }
  // A damaged campaign (not just a stale resume record) still fails safely.
  expect(decodeSave(JSON.stringify({ ...JSON.parse(expand(read('b60-l10-01-cure-crash.json.gz'))), seed: 'x' })).status).toBe('error');

  // Every committed save artifact must load and settle into a stable encoded representation after migration.
  const saveRoot = new URL('../fixtures/saves/', import.meta.url);
  const files = (url: URL): URL[] =>
    readdirSync(url, { withFileTypes: true }).flatMap(entry => {
      const child = new URL(`${entry.name}${entry.isDirectory() ? '/' : ''}`, url);
      return entry.isDirectory() ? files(child) : entry.name === 'README.md' ? [] : [child];
    });
  for (const file of files(saveRoot)) {
    const name = decodeURIComponent(file.pathname.split('/').pop()!);
    const bytes = readFileSync(file);
    const text = file.pathname.endsWith('.br')
      ? brotliDecompressSync(bytes).toString()
      : file.pathname.endsWith('.gz')
        ? gunzipSync(bytes).toString()
        : bytes.toString();
    const parsed = JSON.parse(text);
    const candidates: unknown[] = file.pathname.endsWith('-campaign.json')
      ? Object.values(parsed)
      : parsed?.campaign
        ? [parsed.campaign]
        : [parsed];
    for (const [index, candidate] of candidates.entries()) {
      const source = typeof candidate === 'string' ? candidate : JSON.stringify(candidate);
      const loaded = decodeSave(source);
      expect(loaded.status, `${name}[${index}] loads`).toBe('ok');
      if (loaded.status !== 'ok') continue;
      const first = encodeSave(loaded.save);
      const second = decodeSave(first);
      expect(second.status, `${name}[${index}] re-loads`).toBe('ok');
      if (second.status !== 'ok') continue;
      expect(encodeSave(second.save), `${name}[${index}] byte round-trip`).toBe(first);
      expect(second.save, `${name}[${index}] semantic round-trip`).toEqual(loaded.save);
      for (const result of Object.values(loaded.save.results ?? {})) expect(result).not.toHaveProperty('escapedSurvivors');
    }
  }
});

// N10: the destructive L9 -> L10 crossing commits once, after the scripted ending, and Continue resumes the committed save.
test('crossing handover: needs the finished ending, commits once, drops weapons and transport, keeps passengers and the corgi', () => {
  const rack = (ids: string[]) => ({ rack: ids.map(id => ({ id })) });
  const make = (finished: boolean) => {
    const player = {
      id: 1,
      transform: { x: 3, y: 0.7, z: 4, yaw: 1 },
      health: { current: 10, max: 100 },
      survivor: {
        scriptedClip: 'get-up-prone',
        knockdown: { started: 0, until: 120 },
        attack: { started: 0, endsAt: 120 },
        animation: 'knockdown',
        animationTick: 30,
      },
      weapons: { LEFT: rack(['weapon.bat']), RIGHT: rack(['weapon.shotgun']) },
    };
    const pose = { x: 1, y: 0.7, z: 2, yaw: 0 };
    const corgi = {
      id: 7,
      kind: 'companion',
      archetype: 'char.corgi',
      companion: { path: [], courage: 1, until: 0, barkAt: 0, hurtAt: 0 },
      health: { current: 8, max: 8 },
      transform: pose,
    };
    const rider = { id: 8, kind: 'civilian', health: { current: 40, max: 50 }, transform: pose },
      dead = { id: 9, kind: 'civilian', health: { current: 0, max: 50 }, transform: pose };
    const pickup = { id: 20, pickup: { actionId: 'weapon.shotgun' } },
      crate = { id: 21, pickup: { kind: 'supply' } };
    const entities = new Map<number, unknown>([
      [1, player],
      [7, corgi],
      [8, rider],
      [9, dead],
      [20, pickup],
      [21, crate],
    ]);
    const projectiles = [{}, {}],
      setLoadout = vi.fn(),
      removed: number[] = [];
    const world = {
      tick: 120,
      systems: {
        missions: { controller: { id: 'L9', level: { state: { finished, preCrashDurability: 55 } } } },
        combat: { projectiles, setLoadout },
        progression: { pickups: [{}], campaign: undefined as unknown },
        player: null,
      },
      entities: {
        get: (id: number) => entities.get(id),
        iterate: () => entities.values(),
        remove: (id: number) => {
          removed.push(id);
          entities.delete(id);
        },
      },
      getEntity: (id: number) => entities.get(id),
      spatial: new Map<number, unknown>(),
    };
    const save = preset('L8-default');
    save.transport = { occupants: [{ id: 1 }, corgi, rider, dead] } as never;
    return { save, world, player, projectiles, setLoadout, removed };
  };
  const early = make(false);
  expect(() => commitCrossingHandover(early.save, early.world as never), 'premature commit').toThrow();
  expect(early.save.crossingHandover).toBeUndefined();
  expect(early.save.transport).toBeDefined();

  const { save, world, player, projectiles, setLoadout, removed } = make(true);
  const before = [...new Set([...save.ownedActions, 'weapon.bat', 'weapon.shotgun'])].filter(id => catalog[id].category !== 'ability');
  commitCrossingHandover(save, world as never);
  expect(player.survivor.scriptedClip, 'L10 handover releases the completed L9 get-up pose').toBeUndefined();
  expect(player.survivor.knockdown).toBeUndefined();
  expect(player.survivor.attack).toBeUndefined();
  expect(player.survivor.animation, 'handover starts ordinary on-foot locomotion').toBe('idle');
  expect(player.survivor.animationTick).toBe(120);
  expect(player.health.current, 'handover restores ordinary on-foot health').toBe(100);
  const handover = save.crossingHandover!;
  expect(handover.applied && handover.checkpoint).toBe('cure-crash');
  expect([...handover.lostWeapons].sort(), 'every combat weapon is lost').toEqual(before.sort());
  expect(handover.preCrashDurability).toBe(55);
  expect(
    handover.shelteredPassengers.map(e => e.id),
    'living non-companion passengers shelter',
  ).toEqual([8]);
  expect(handover.corgi?.id, 'the corgi comes along').toBe(7);
  expect(save.racks).toEqual({ LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] });
  expect(save.selectedAction).toBe('weapon.fists');
  expect(save.ownedActions.filter(id => catalog[id].category !== 'ability')).toEqual(['weapon.fists']);
  expect([save.completedThrough, save.unlockedLevel]).toEqual(['L9', 'L10']);
  expect([save.transport, save.pending, save.l9Crash], 'transport and L9 state are removed').toEqual([undefined, undefined, undefined]);
  expect(
    [projectiles.length, removed, world.systems.progression.pickups],
    'projectiles and weapon pickups are cleared (other pickups stay)',
  ).toEqual([0, [20], []]);
  expect(setLoadout).toHaveBeenCalledWith(['weapon.fists'], ['weapon.fists']);
  expect(player.health.current, 'healed').toBe(100);

  const snapshot = structuredClone(save),
    healthAfter = player.health.current;
  player.health.current = 5;
  commitCrossingHandover(save, world as never);
  expect(save, 'a repeated commit changes nothing').toEqual(snapshot);
  expect(player.health.current).toBe(5);
  expect(healthAfter).toBe(100);

  const continued = decodeSave(encodeSave(save));
  expect(continued.status, 'Continue loads the committed save').toBe('ok');
  expect((continued as { save: CampaignSave }).save.crossingHandover).toEqual(save.crossingHandover);
  expect(validateSave(save)).toBe(true);
  // Replaying L8 from this post-crash save must not persist a second transport.
  const pose = { x: 0, y: 0.7, z: 0, yaw: 0 },
    health = { current: 100, max: 100 };
  const transport = {
    tick: 0,
    infiniteCharges: true,
    vehicle: { id: 2, archetype: 'vehicle.military-apc', transform: pose, health, vehicle: { driver: 1, passengers: [] } },
    occupants: [{ id: 1, transform: pose, health }],
  } as never;
  expect(recordL8Transport(save, transport)).toBe(false);
  completeCampaignLevel(save, 'L8', result, fakeWorld(save.racks, 'weapon.fire-axe'));
  expect(save.transport).toBeUndefined();
  expect(validateSave(save)).toBe(true);
  expect(decodeSave(encodeSave(save)).status).toBe('ok');
  const preCrashReplay = preset('L9-default');
  const floorTransport = structuredClone(transport) as {
    vehicle: { health: { current: number }; vehicle: { floor?: boolean } };
    occupants: unknown[];
  };
  floorTransport.vehicle.health = { ...floorTransport.vehicle.health, current: 0 };
  (floorTransport.occupants[0] as { health: { current: number } }).health.current = 100;
  floorTransport.vehicle.vehicle.floor = true;
  expect(validTransport(floorTransport), 'typed L9 floor rule admits the carried vehicle').toBe(true);
  expect(
    validateSave({ ...preCrashReplay, transport: floorTransport } as CampaignSave),
    'L9 admits its zero-health armoured floor vehicle',
  ).toBe(true);
  floorTransport.vehicle.vehicle.floor = false;
  expect(validTransport(floorTransport), 'zero-health APC without the L9 floor is rejected').toBe(false);
  floorTransport.vehicle.vehicle.floor = true;
  floorTransport.vehicle.health.current = -1;
  expect(validTransport(floorTransport), 'negative health is never admitted').toBe(false);
  expect(recordL8Transport(preCrashReplay, transport)).toBe(true);
  completeCampaignLevel(preCrashReplay, 'L8', result, fakeWorld(preCrashReplay.racks, 'weapon.fire-axe'));
  expect(decodeSave(encodeSave(preCrashReplay)).status).toBe('ok');
});

test('rewards: a saved reward screen round-trips at each phase and cannot be claimed twice; gear tiers follow the default path', () => {
  const save = newCampaign();
  save.ownedActions.push('weapon.bat');
  beginRewards(save, 'L1');
  expect(validateSave(save)).toBe(true);
  revealCards(save);
  expect(validateSave(save)).toBe(true);
  pickUpgrades(save, save.pending!.cards.slice(0, 2));
  expect(validateSave(save)).toBe(true);
  finishRewards(save, save.racks);
  expect(() => beginRewards(save, 'L1')).toThrow();
  expect((['L2', 'L3', 'L4', 'L5', 'L6'] as const).map(level => gearTier(preset(`${level}-default`)))).toEqual([0, 1, 2, 3, 4]);
  // Ending credits name the L8 survivors who got out and remember the ones lost.
  expect(epilogueSurvivorLines(['dale', 'rosa', 'okafor', 'mia', 'sam'])).toEqual([
    'Dale, Rosa, Mr. Okafor, Mia, Sam: safe at the evacuation point.',
  ]);
  expect(epilogueSurvivorLines(['rosa', 'mia'])).toEqual([
    'Rosa, Mia: safe at the evacuation point.',
    'Remembered: Dale, Mr. Okafor, Sam.',
  ]);
  expect(epilogueSurvivorLines(undefined)).toEqual([]);
});

test('L10 roadblocks open when the admitted cohort is down on both tiers; death-retry survivors respect the respawn ring', async () => {
  const groups = ['setpiece-quarantine-gate', 'setpiece-burning-convoy', 'setpiece-dark-underpass', 'setpiece-field-hospital'];
  for (const tier of ['high', 'low'] as const) {
    const world = await loadLevel('L10', 1, undefined, 0, { quality: tier });
    try {
      const encounters = l10EncountersOf(world)!;
      for (const groupId of groups) {
        const group = curePaceEncounters.find(g => g.id === groupId)!;
        const slots = cureEncounterSlots(group);
        const gateId = world.systems.interactables!.spawn('gate', { x: group.at[0], z: 95 }, { halfX: 0.2, halfZ: 50, radius: 2 });
        const gate = world.entities.get(gateId)!;
        gate.archetype = 'device.l10-roadblock';
        world.systems.interactables!.block(
          gateId,
          { x: group.at[0], y: 0.7, z: 95, halfX: 0.2, halfY: 1.2, halfZ: 50 },
          { faceReach: true },
        );
        (encounters.state.roadblockGates ??= {})[groupId] = gateId;
        (encounters.state.roadblockMountedApproach ??= {})[groupId] = true;
        (encounters.state.roadblockDismounted ??= {})[groupId] = true;
        for (const slot of slots) encounters.state.spawned[`${slot.key}:0`] = -1;
        delete encounters.state.spawned[`${slots[2].key}:0`];
        const actorId = world.systems.infected!.spawn('infected.runner', { x: 5, z: 0 }, { offNav: true });
        encounters.state.spawned[`${slots[0].key}:0`] = actorId;
        const actor = world.entities.get(actorId)!;
        const survivorId = world.systems.infected!.spawn('infected.runner', { x: 6, z: 0 }, { offNav: true });
        encounters.state.spawned[`${slots[1].key}:0`] = survivorId;
        const survivor = world.entities.get(survivorId)!;
        const hit = {
          attackId: 1,
          actionId: 'weapon.handgun',
          sourceId: 1,
          targetId: actorId,
          origin: { x: 0, z: 0 },
          direction: { x: 1, z: 0 },
          base: actor.health.current,
          multiplier: 1,
          type: 'melee' as const,
          knockback: 0,
          stagger: 0,
        };
        world.systems.combat!.damage.apply(hit);
        expect(actor.infected!.recoverAt, `${tier}/${groupId} knockdown`).toBeGreaterThan(world.tick);
        expect(gate.interactable!.open, `${tier}/${groupId} recoverable actor`).toBe(false);
        const tick = world.tick;
        world.systems.combat!.damage.apply({ ...hit, actionId: 'weapon.rocket-launcher', type: 'explosive' });
        expect(gate.interactable!.open, `${tier}/${groupId} surviving member`).toBe(false);
        world.systems.combat!.damage.apply({ ...hit, targetId: survivorId, base: survivor.health.current });
        world.update();
        expect(world.tick).toBe(tick + 1);
        expect(gate.interactable!.open, `${tier}/${groupId} final admitted knockdown with an unfilled slot`).toBe(true);
        expect(world.systems.interactables!.walls.some(w => w.entityId === gateId)).toBe(false);
        expect(world.entities.get(actorId)).toBeDefined();
        expect(world.entities.get(survivorId)?.infected?.recoverAt).toBeGreaterThan(world.tick);
      }
    } finally {
      world.dispose();
    }
  }
  await l10CarriedRetry();
});

/** L10 death retry: carried killers return to their authored slot and nothing re-enters the respawn ring before its delay. */
async function l10CarriedRetry(): Promise<void> {
  // 2026-11-29 (c8): survivors re-admitted where they stood camped the death spot at full health (31 high deaths
  // in a row at x 3065) and re-entered the 150 m mercy ring 0.1 s after the clear (low, l10-quarantine-gate).
  const world = await loadLevel('L10', 1, undefined, 0, { quality: 'high' });
  try {
    const encounters = l10EncountersOf(world)!,
      ai = world.systems.infected!,
      player = world.entities.get(1)!;
    vi.spyOn(world.systems.chunks!, 'resident').mockReturnValue(true);
    vi.spyOn(ai.director, 'safe').mockImplementation((_id, at) => Math.hypot(at.x - player.transform.x, at.z - player.transform.z) >= 18);
    // Nav is resident only near the crash site at load, so the rule is exercised on the first road group.
    const group = cureEncounters.find(g => g.id === 'crash-bend')!;
    const [killerSlot, bystanderSlot] = cureEncounterSlots(group);
    const lane = (encounters.state.laneOffsets ?? {})[group.id] ?? 0,
      slot = { x: killerSlot.x, z: killerSlot.z + lane };
    const onNav = (x: number, z: number, archetype: string) => cureEncounterSpot(ai.nav, { x, z, archetype }, undefined, 33)!;
    const died = onNav(slot.x + 10, slot.z, killerSlot.archetype);
    Object.assign(player.transform, { x: died.x, z: died.z });
    const killer = ai.spawn(killerSlot.archetype, onNav(died.x + 2, died.z, killerSlot.archetype));
    const stood = onNav(slot.x - 40, slot.z, bystanderSlot.archetype),
      bystander = ai.spawn(bystanderSlot.archetype, stood);
    encounters.state.spawned[`${killerSlot.key}:0`] = killer;
    encounters.state.spawned[`${bystanderSlot.key}:0`] = bystander;
    world.events.emit({ type: 'player.died', tick: world.tick, id: 1 });
    for (const id of [killer, bystander]) ai.release(world.entities.get(id)!);
    const anchor = { x: slot.x - 80, z: slot.z };
    Object.assign(player.transform, anchor);
    world.respawnRing = { ...anchor, radius: 160, until: world.tick + 900 };
    const admit = () => l10Internals(encounters).admitCarried(1);
    const admitted = (key: string) => {
      const id = encounters.state.spawned[key];
      return id !== killer && id !== bystander && id >= 0 ? world.entities.get(id) : undefined;
    };
    admit();
    expect(admitted(`${killerSlot.key}:0`), 'no killer inside the respawn ring during the delay').toBeUndefined();
    expect(admitted(`${bystanderSlot.key}:0`), 'no bystander inside the respawn ring during the delay').toBeUndefined();
    world.tick += 901;
    admit();
    const back = admitted(`${killerSlot.key}:0`)!,
      stays = admitted(`${bystanderSlot.key}:0`)!;
    expect(back, 'killer re-admitted after the delay').toBeDefined();
    expect(
      Math.hypot(back.transform.x - slot.x, back.transform.z - slot.z),
      'killer returns to its authored slot, not to the death spot',
    ).toBeLessThan(6.5);
    expect(stays, 'unengaged survivor re-admitted after the delay').toBeDefined();
    expect(
      Math.hypot(stays.transform.x - stood.x, stays.transform.z - stood.z),
      'an unengaged survivor resumes where it stood',
    ).toBeLessThan(0.1);
  } finally {
    vi.restoreAllMocks();
    world.dispose();
  }
}

test('save migration: a saved infected human brain (`infected.l1`) loads as `infected.human`, civilian panic state (`civilian.l1`) as `civilian.panic`', () => {
  const brain = { mode: 'chase', targetId: 1 };
  const legacy = { state: 'chase', l8ShotRefreshAt: 120 };
  const raw = {
    version: 2,
    levelResume: {
      current: {
        entities: [
          { id: 7, infected: { state: 'chase', l1: brain }, civilian: { l1: { walkSpeed: 1 } } },
          { id: 8, infected: legacy },
          { id: 9, civilian: { state: 'flee', panic: { walkSpeed: 2 }, l1: { walkSpeed: 3 } } },
          { id: 10, infected: { state: 'chase', cureRegion: 'dispersal-complex' }, civilian: { zooAnimal: 'lion', routine: 'zoo' } },
        ],
      },
    },
  };
  const entities = (migrate(raw) as { levelResume: { current: { entities: Record<string, unknown>[] } } }).levelResume.current.entities;
  const entity = entities[0];
  expect(entity.infected).toEqual({ state: 'chase', human: brain });
  expect(entity.civilian, 'the panic layer keeps its state under its neutral key').toEqual({ panic: { walkSpeed: 1 } });
  expect(entities[2].civilian, 'a current key wins; the old one is left alone').toEqual({
    state: 'flee',
    panic: { walkSpeed: 2 },
    l1: { walkSpeed: 3 },
  });
  // Shared mechanics rename fields that no longer belong to a level package.
  expect(entities[1].infected, 'level-named infected keys').toEqual({
    state: 'chase',
    shotRefreshAt: 120,
  });
  // The encounter region and the enclosure animal load under their neutral names.
  expect(entities[3]).toEqual({
    id: 10,
    infected: { state: 'chase', encounterRegion: 'dispersal-complex' },
    civilian: { enclosureAnimal: 'lion', routine: 'enclosure' },
  });
});

test('old L4 actor state survives save decode and a subsequent save round trip under its level actor key', () => {
  const old = {
    ...JSON.parse(encodeSave(preset('L4-default'))),
    version: 2,
    unlockedLevel: 4,
    shelterEntry: { x: 1.25, z: -4, yaw: 0.75 },
    survivors: ['dale'],
    rescuedSurvivors: [
      {
        id: 1000,
        kind: 'civilian',
        archetype: 'npc.civilian',
        transform: { x: 1, y: 0, z: 2, yaw: 0 },
        health: { current: 100, max: 100 },
        appearance: { asset: 'npc.dale.aftermath' },
        civilian: { state: 'calm', survivor: { key: 'dale' } },
      },
    ],
    stationOccupants: Array.from({ length: 20 }, (_, i) => ({
      id: i + 2,
      kind: 'civilian',
      archetype: 'npc.civilian',
      transform: { x: 1, y: 0, z: 2, yaw: 0 },
      health: { current: 100, max: 100 },
      appearance: { asset: 'npc.civilian.default' },
      civilian: { state: 'calm' },
      ...(i === 0
        ? { infected: { state: 'chase', l4ArmyApproach: true, l4FlankTarget: 9 } }
        : i === 1
          ? { infected: { state: 'chase', l4ArmyApproach: false } }
          : {}),
    })),
  };
  const migrated = decodeSave(JSON.stringify(old));
  expect(migrated.status).toBe('ok');
  if (migrated.status !== 'ok') return;
  const actor = migrated.save.stationOccupants![0];
  expect(actor.levelActor?.l4Retreat).toMatchObject({ armyApproach: true, flankTarget: 9 });
  expect(actor.infected).not.toHaveProperty('l4ArmyApproach');
  expect(actor.infected).not.toHaveProperty('l4FlankTarget');
  expect(migrated.save.stationOccupants![1].infected).not.toHaveProperty('l4ArmyApproach');
  const firstSave = encodeSave(migrated.save);
  const reloaded = decodeSave(firstSave);
  expect(reloaded).toEqual(migrated);
  expect(reloaded.status === 'ok' && encodeSave(reloaded.save)).toBe(firstSave);
});

test('save migration: a saved mission lighting preset under its former level name loads under its mood name', () => {
  const raw = {
    version: 2,
    levelResume: {
      current: { state: { timeOfDay: 'L6' }, entities: [] },
      checkpoint: { state: { timeOfDay: 'night-run' }, entities: [] },
    },
  };
  const resume = (migrate(raw) as { levelResume: Record<'current' | 'checkpoint', { state: { timeOfDay: string } }> }).levelResume;
  expect(resume.current.state.timeOfDay).toBe('city-night');
  expect(resume.checkpoint.state.timeOfDay, 'a current name is kept').toBe('night-run');
  expect(raw.levelResume.current.state.timeOfDay, 'the raw save is not mutated').toBe('L6');
});

test('save migration v2 -> v3: the L10 resume migrates its own encounter seam; an old L10 resume loads', async () => {
  const seams = {
    l10Encounters: { spawned: {}, medkits: {}, weapons: {}, assaultTicks: 0, pressureTick: 900 },
  };
  const raw = {
    version: 2,
    unlockedLevel: 10,
    levelResume: {
      current: {
        tick: 900,
        seams,
        entities: [{ id: 8, civilian: { schedule: [{ anchor: 'l1/walk' }, { anchor: 'l1/look' }, { anchor: 'l2/haven' }] } }],
      },
      checkpoint: {
        tick: 600,
        seams: { l10Encounters: { spawned: {}, medkits: {}, weapons: {}, assaultTicks: 0, pressureTick: 600 } },
        entities: [{ id: 9, civilian: { schedule: [{ anchor: 'l1/chat' }, { anchor: 'l1/seat' }, { anchor: 'l1/flowers' }] } }],
      },
    },
  };
  const migrated = migrate(raw) as {
    version: number;
    levelResume: {
      level: string;
      current: { seams: typeof seams; entities: { civilian: { schedule: { anchor: string }[] } }[] };
      checkpoint: { seams: unknown; entities: { civilian: { schedule: { anchor: string }[] } }[] };
    };
  };
  expect(migrated.version).toBe(3);
  expect(migrated.levelResume.current.seams.l10Encounters).toEqual({ spawned: {}, medkits: {}, weapons: {}, assaultTicks: 0 });
  expect(migrated.levelResume.checkpoint.seams).toEqual({ l10Encounters: { spawned: {}, medkits: {}, weapons: {}, assaultTicks: 0 } });
  expect(migrated.levelResume.level).toBe('L10');
  expect(migrated.levelResume.current.entities[0].civilian.schedule.map(item => item.anchor)).toEqual([
    'civ/walk',
    'civ/look',
    'civ/haven',
  ]);
  expect(migrated.levelResume.checkpoint.entities[0].civilian.schedule.map(item => item.anchor)).toEqual([
    'civ/chat',
    'civ/seat',
    'civ/flowers',
  ]);
  expect(raw.levelResume.current.seams.l10Encounters.pressureTick, 'the raw save is not mutated').toBe(900);

  // A real pre-F7 L10 resume (v2, encounter seam with pressureTick) decodes and resumes on the saved clock.
  const f = JSON.parse(gunzipSync(readFileSync('tests/fixtures/saves/qa/s146-l10-farm-melee-contact.json.gz')).toString());
  const decoded = decodeSave(JSON.stringify(f.campaign));
  expect(decoded.status).toBe('ok');
  if (decoded.status !== 'ok') return;
  expect(decoded.save.version).toBe(3);
  expect(decoded.save.levelResume?.level).toBe('L10');
  expect(decodeSave(encodeSave(decoded.save))).toEqual(decoded);
  expect(JSON.stringify(decoded.save.levelResume)).not.toContain('pressureTick');
  const world = await loadLevel('L10', 1, decoded.save);
  try {
    world.systems.missions!.loadResume(decoded.save.levelResume!);
    expect(world.tick).toBe(decoded.save.levelResume!.current.tick);
    for (let i = 0; i < 120; i++) world.update();
    expect(world.systems.missions!.state.phase).toBe('playing');
  } finally {
    world.dispose();
  }
}, 120_000);

test('save migration: an old L8 checkpoint seam (door tuples) restores and saves in the current shape', async () => {
  expect(migrateL8Seam({ state: {} })).toMatchObject({
    state: {
      plazaBursts: 0, plazaWaveAt: 0, sealedAt: 0, routeStage: -1, routeNode: 0, legWaves: 0,
      guideDone: 0, guideLeg: 0, guideArrivedAt: 0, lionUntil: 0,
    },
  });
  expect(
    (
      migrateL8Seam({ doors: [['door-b', { x: 3, z: 4, at: 5 }]], boarding: { state: { boarded: [7] }, tick: 900 }, tick: 900 }) as {
        boarding: unknown;
      }
    ).boarding,
    'the wrapped boarding record is unwrapped',
  ).toEqual({ boarded: [7] });
  const fixture = readFixture('tests/fixtures/saves/qa/l8-before-gorilla.json.br'),
    resume = structuredClone(fixture.resume) as {
      current: { seams: Record<string, Record<string, unknown>> };
      checkpoint: { seams: Record<string, Record<string, unknown>> };
    };
  for (const key of ['current', 'checkpoint'] as const) {
    const seam = (resume[key].seams.l8 = {
      ...resume[key].seams.l8,
      tick: 900,
      doors: [['door-a', { x: 1, z: 2, at: 700 }]],
    });
    expect(Array.isArray((seam.doors as unknown[])[0]), 'the old tuple shape is what loads').toBe(true);
  }
  const world = await loadLevel('L8', 1, fixture.campaign);
  try {
    const mission = world.systems.missions!;
    mission.begin();
    mission.loadResume(resume as Parameters<typeof mission.loadResume>[0]);
    expect(world.doors.opened.get('door-a'), 'the old door tuple restored through the L8 seam').toMatchObject({ x: 1, z: 2 });
    const seams = mission.saveResume().current.seams as Record<string, Record<string, unknown>>,
      seam = seams.l8;
    expect(seam, 'the L8 seam owns its payload').toBeDefined();
    expect(seam).not.toHaveProperty('tick');
    expect(seam.doors).toEqual([{ id: 'door-a', door: { x: 1, z: 2, at: 700 } }]);
  } finally {
    world.dispose();
  }
}, 120_000);
