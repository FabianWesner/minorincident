import { campaignEndingComplete } from '../../tools/qa/acceptance/levels/L10/startup';
import { canCoverUnarmed } from '../../tools/qa/acceptance/levels/L6/playtest';
import { levelScript } from '../../tools/playtest/level-scripts';
import { installThreatObserver } from '../../tools/playtest/threat-observer';
// QA drivers used by every pre-deploy check: the real-input playtest driver (tools/playtest) and Scene Lab specs.
// A broken stuck detector or spec validator silently turns the PO-style QA green.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import manifest from '../../src/assets/manifest.json' with { type: 'json' };
import type { AssetDef } from '../../src/assets/types';
import { validateSpec, type SceneSpec } from '../../src/debug/scenelab/spec';
import { frameInterval, longFrameCause, type FrameState } from '../../tools/playtest/frames';
import { PlaytestProgress, qualifyingUnhittableAttacks, type ProgressSample } from '../../tools/playtest/progress';
import { captureZooms, visibleBoarder, type Body, type Eyes } from '../../tools/playtest/eyes';
import { campaignEndingWaiting, needsZoomInput, observeWithin } from '../../tools/playtest/startup';
import { PNG } from 'pngjs';
import { courierBodyPixels } from '../../tools/scenelab/run';
import { hueDistance, lookStats, LOW_CHROMA } from '../../tools/scenelab/look';
import { edgeNoise } from '../../tools/scenelab/edge-noise';
import { VehicleRouteRecovery } from '../../tools/playtest/driving';

const sample = (seconds: number, fields: Partial<ProgressSample> = {}): ProgressSample => ({
  context: 'L6|retreat',
  text: 'Cover the retreat · 12 m',
  distance: 12,
  player: { x: 0, z: 15 },
  marker: { x: 12, z: 15 },
  tick: seconds * 60,
  nowMs: seconds * 1000,
  ...fields,
});

test('playtest stuck detection: following a moving ring is progress; a parked courier, a 30 s loop or a static zero-distance objective is not', () => {
  let frame: FrameRequestCallback = () => {};
  const receipts: unknown[] = [];
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const world = {
    systems: { missions: {} },
    scenario: 'L6',
    events: {
      on: (name: string, fn: (event: unknown) => void) => {
        listeners.set(name, [...(listeners.get(name) ?? []), fn]);
      },
    },
  };
  vi.stubGlobal('window', {
    __SCENE__: { game: { world } },
    qaScreamCapture: (e: unknown) => {
      receipts.push(e);
    },
  });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frame = fn;
  });
  try {
    installThreatObserver(false, {}, { threat: false, hold: false, scream: true });
    (window as unknown as { __startScreamObserver: () => void }).__startScreamObserver();
    frame(0);
    expect(listeners.get('telegraph')).toHaveLength(1);
    for (const level of ['L6', 'L7', 'L9', 'L10']) {
      if (level !== 'L6') {
        world.scenario = level;
        world.systems.missions = {};
        listeners.clear();
        frame(0);
      }
      listeners.get('telegraph')![0]({ type: 'telegraph', special: 'alpha.roar', tick: 123 });
      listeners.get('noise')![0]({ type: 'noise', kind: 'scream', tick: 124 });
    }
    expect(receipts).toHaveLength(8);
    expect(receipts).toContainEqual(expect.objectContaining({ level: 'L7', special: 'alpha.roar', warning: 'alpha-roar' }));
    expect(receipts).toContainEqual(expect.objectContaining({ level: 'L10', kind: 'scream' }));
  } finally {
    vi.unstubAllGlobals();
  }

  for (const gun of ['weapon.hunting-rifle', 'weapon.assault-rifle', 'weapon.nail-gun']) {
    expect(
      levelScript('L10').combat.equipment({
        weapons: ['weapon.fire-axe', gun],
        emptyWeapons: [],
        nearestEnemy: Infinity,
        requested: undefined,
        crowd: undefined,
        closeThreat: false,
      }),
    ).toBe(gun);
    expect(
      levelScript('L10').combat.equipment({
        weapons: ['weapon.fire-axe', gun],
        emptyWeapons: [gun],
        nearestEnemy: Infinity,
        requested: undefined,
        crowd: undefined,
        closeThreat: false,
      }),
    ).toBe('weapon.fire-axe');
  }
  expect(levelScript('L9').combat.status({ objective: 'Hold the hatch', player: { riding: true } } as Eyes).admitted).toBe(true);
  expect(captureZooms).toEqual([1, 1.5]);
  expect(levelScript('L9').combat.status({ objective: 'Drive through the horde', player: { riding: true } } as Eyes).admitted).toBe(false);
  expect(levelScript('L8').combat.status({ objective: 'Hold the hatch', player: { riding: true } } as Eyes).admitted).toBe(false);
  expect(visibleBoarder(true, true, { x: 640, y: 360 }, { w: 1280, h: 720 })).toBe(true);
  expect(visibleBoarder(true, false, { x: 640, y: 360 }, { w: 1280, h: 720 })).toBe(false);
  expect(visibleBoarder(true, true, { x: 1400, y: 360 }, { w: 1280, h: 720 })).toBe(false);
  const group = [{ x: 12, z: 0, hp: 100, drawn: true, corpse: false }];
  const groupEyes = (x: number, step = '') => ({ player: { x, z: 0 }, allies: group, step }) as unknown as Eyes;
  expect(levelScript('L7').navigation.decide(groupEyes(0), false).groupTarget).toBeNull();
  expect(levelScript('L7').navigation.decide(groupEyes(-7), false).groupTarget).toEqual({ x: 12, z: 0 });
  expect(levelScript('L6').navigation.decide(groupEyes(0, 'exit'), false).groupTarget).toEqual({ x: 12, z: 0 });
  expect(qualifyingUnhittableAttacks([], 7, 540)).toEqual([]); // nine seconds, zero resolved attacks
  const misses = Array.from({ length: 8 }, (_, i) => ({ attackId: i, tick: 60 + i * 60, queryIds: [], hitIds: [], damage: [] }));
  expect(qualifyingUnhittableAttacks(misses, 7, 540)).toEqual([]);
  const accepted = misses.map(row => ({ ...row, queryIds: [7] }));
  expect(qualifyingUnhittableAttacks(accepted, 7, 540)).toHaveLength(8);
  expect(
    qualifyingUnhittableAttacks(
      [...accepted, { attackId: 9, tick: 540, queryIds: [7], hitIds: [7], damage: [{ targetId: 7, amount: 1 }] }],
      7,
      540,
    ),
  ).toEqual([]);
  const follow = new PlaytestProgress();
  follow.update(sample(0));
  for (let t = 1; t <= 45; t++)
    expect(follow.update(sample(t, { player: { x: t * 2.2, z: 15 }, marker: { x: t * 2.2 + 12, z: 15 } })).seconds).toBeLessThan(2);
  const parked = new PlaytestProgress();
  parked.update(sample(0));
  expect(parked.update(sample(31, { marker: { x: 80, z: 15 } })).seconds).toBe(31);
  const emptyHud = new PlaytestProgress();
  emptyHud.update(sample(0, { text: '', distance: null, marker: null }));
  expect(emptyHud.update(sample(30, { text: '', distance: null, marker: null })).seconds).toBe(0);
  expect(emptyHud.update(sample(31, { text: 'Reach the bridge', distance: 30, marker: { x: 30, z: 15 } })).seconds).toBe(0);
  const loop = new PlaytestProgress();
  loop.update(sample(0));
  loop.update(sample(1, { player: { x: 3, z: 15 }, marker: { x: 15, z: 15 } }));
  for (let t = 2; t <= 35; t++) loop.update(sample(t, { player: { x: t % 2 ? 3 : 0, z: 15 }, marker: { x: t % 2 ? 15 : 12, z: 15 } }));
  expect(loop.update(sample(36)).seconds).toBeGreaterThan(30);
  const bring = new PlaytestProgress();
  bring.update(sample(0, { text: 'Waiting for departure · 42 s' }));
  expect(bring.update(sample(10, { text: 'Waiting for departure · 32 s' })).seconds).toBe(0);
  bring.update(sample(11, { text: 'Bring the injured survivor · 0 m', distance: 0 }));
  expect(bring.update(sample(42, { text: 'Bring the injured survivor · 0 m', distance: 0 })).seconds).toBe(31);
  const respawn = new PlaytestProgress();
  respawn.update(sample(0, { player: { x: 50, z: 15 }, marker: { x: 62, z: 15 } }));
  expect(respawn.update(sample(0.1, { player: { x: 2, z: 15 }, marker: { x: 14, z: 15 } })).reason).toBe('view-change');
  const detour = new PlaytestProgress(),
    barrier = (t: number, z: number) =>
      sample(t, {
        player: { x: 0, z },
        marker: { x: 380, z: 0 },
        distance: Math.hypot(380, z),
        text: 'Bring the cure to the dispersal complex',
      });
  detour.update(barrier(0, 0));
  for (let t = 1; t <= 30; t++) expect(detour.update(barrier(t, -t * 2)).seconds).toBeLessThan(3);
  for (let t = 31; t <= 65; t++) detour.update(barrier(t, t % 2 ? -58 : -60));
  expect(detour.update(barrier(66, -60)).seconds).toBeGreaterThan(30);
  const runaway = new PlaytestProgress();
  runaway.update(barrier(0, 0));
  for (let t = 1; t <= 80; t++) runaway.update(barrier(t, -t * 2));
  expect(runaway.update(barrier(81, -162)).seconds).toBeGreaterThan(30);
  const recovery = new VehicleRouteRecovery(),
    goal = { x: 100, z: 0 };
  expect(recovery.keys({ x: 0, z: 0 }, goal, 0)).toBeNull();
  expect(recovery.keys({ x: 4, z: 0 }, goal, 3000)).toBeNull();
  expect(recovery.keys({ x: 1, z: 1 }, goal, 9000)).toEqual(['KeyS', 'KeyA']);
  expect(recovery.keys({ x: 1, z: 1 }, goal, 9500)).toEqual(['KeyS', 'KeyA']);
  expect(recovery.keys({ x: 2, z: 1 }, goal, 11000)).toBeNull();
  expect(recovery.keys({ x: 10, z: 0 }, { x: 120, z: 0 }, 12000)).toBeNull();
  const fight = new PlaytestProgress();
  fight.update(sample(0, { enemies: [{ id: 1, hp: 100 }] }));
  expect(fight.update(sample(20, { enemies: [{ id: 1, hp: 75 }] })).reason).toBe('damage');
  expect(fight.update(sample(41, { enemies: [{ id: 1, hp: 75 }] })).seconds).toBe(21);
  const pursuit = new PlaytestProgress(),
    pursue = (t: number, megaBand: ProgressSample['megaBand']) =>
      sample(t, { context: 'L10|mega', text: 'Kill the Mega Alpha', distance: null, marker: null, megaBand });
  pursuit.update(pursue(0, 'distant'));
  expect(pursuit.update(pursue(80, 'approaching')).reason).toBe('nearer-band');
  expect(pursuit.update(pursue(171, 'approaching')).seconds).toBe(91);
  expect(pursuit.update(pursue(172, 'distant')).reason).toBe(null);
  expect(pursuit.update(pursue(173, 'near')).reason).toBe('nearer-band');
  expect(fight.update(sample(42, { enemies: [{ id: 1, hp: 100 }] })).reason).toBeNull();
  expect(fight.update(sample(43, { enemies: [{ id: 1, hp: 75 }] })).reason).toBeNull();
  expect(fight.update(sample(44, { enemies: [{ id: 1, hp: 50 }] })).reason).toBe('damage');
  expect(fight.update(sample(65, { enemies: [{ id: 2, hp: 100 }] })).seconds).toBe(21);
});

test('playtest session: success only after real credits; an unresponsive renderer fails in budget; frame stalls are guarded outside loading', async () => {
  expect(needsZoomInput(1.51, 1.5)).toBe(false);
  expect(needsZoomInput(1.52, 1.5)).toBe(false);
  expect(needsZoomInput(NaN, 1.5)).toBe(true);
  expect(needsZoomInput(1.53, 1.5)).toBe(true);
  const done = { level: 'L10', phase: 'progression', creditsFinished: true, endingPhase: 'done', completedThrough: 'L10' };
  expect(campaignEndingComplete(done)).toBe(true);
  for (const partial of [{ creditsFinished: false }, { endingPhase: 'credits' }, { completedThrough: 'L9' }, { phase: 'playing' }])
    expect(campaignEndingComplete({ ...done, ...partial })).toBe(false);
  for (const phase of ['playable', 'title', 'credits']) expect(campaignEndingWaiting(phase)).toBe(true);
  expect(campaignEndingWaiting('done')).toBe(false);
  vi.useFakeTimers();
  try {
    const failure = expect(observeWithin(new Promise<never>(() => {}), 100)).rejects.toThrow('browser renderer is unresponsive');
    await vi.advanceTimersByTimeAsync(100);
    await failure;
    expect(vi.getTimerCount()).toBe(0);
    expect(await observeWithin(Promise.resolve('frame'))).toBe('frame');
  } finally {
    vi.useRealTimers();
  }
  const playing = (at: number): FrameState => ({ at, level: 'L10', tick: 0, phase: 'playing', loading: false, x: 547, z: 0 });
  const loading = { ...playing(100), loading: true };
  expect(frameInterval(playing(0), loading, null)).toMatchObject({ loading: true, playMs: 0 });
  expect(frameInterval(loading, playing(3000), 2990).playMs).toBe(10);
  expect(frameInterval(playing(3300), { ...playing(4170), tick: 2965 }, 3000).playMs).toBe(870);
  // g-l10-mega-hitch: a frame the page spent idle (no long task, no shader build) was held back outside the game.
  expect(longFrameCause({ playMs: 2400, busyMs: 0, frameBuilds: 0 })).toBe('external');
  expect(longFrameCause({ playMs: 2400, busyMs: 400, frameBuilds: 0 })).toBe('external');
  expect(longFrameCause({ playMs: 2400, busyMs: 600, frameBuilds: 0 })).toBe('game');
  expect(longFrameCause({ playMs: 300, busyMs: 60, frameBuilds: 0 })).toBe('game');
  expect(longFrameCause({ playMs: 2400, busyMs: 0, frameBuilds: 3 })).toBe('game');
  expect(longFrameCause({ playMs: 2400, busyMs: undefined, frameBuilds: 0 })).toBe('game');
});

test('Scene Lab checks both the fitted street mesh and its crowd rig', () => {
  const assets = new Map((manifest as AssetDef[]).map(a => [a.id, a]));
  const scene: SceneSpec = { actors: [{ kind: 'infected', look: { model: 'inf.construction-worker' } }] };
  expect(validateSpec(scene, assets)).toEqual([]);
  for (const id of ['skin.inf.construction-worker', 'inf.firefighter']) {
    const incomplete = new Map(assets);
    incomplete.delete(id);
    expect(validateSpec(scene, incomplete).join(' ')).toMatch(/accepted v2 crowd asset/);
  }
});

test('Scene Lab: spec validation and colour probes keep QA failures meaningful', () => {
  const assets = new Map((manifest as AssetDef[]).map(a => [a.id, a]));
  const errors = validateSpec(
    { props: [{ asset: 'prop.nope', at: [0, 0] }], actors: [{ kind: 'courier' }, { kind: 'courier' }], ground: 'district' },
    assets,
  ).join('\n');
  expect(errors).toMatch(/unknown manifest id prop\.nope/);
  expect(errors).toMatch(/at most one courier/);
  expect(errors).toMatch(/needs layout\.district/);
  const scene: SceneSpec = { actors: [{ kind: 'courier' }] };
  expect(validateSpec(scene, assets)).toEqual([]);
  expect(validateSpec({ ...scene, actors: [...scene.actors!, { kind: 'courier' }] }, assets).join('\n')).toMatch(/at most one courier/);
  expect(scene.actors).toHaveLength(1);
  for (const file of readdirSync('specs/scenes').filter(f => f.endsWith('.json')))
    expect(validateSpec(JSON.parse(readFileSync(`specs/scenes/${file}`, 'utf8')) as SceneSpec, assets), file).toEqual([]);
  const pixels = (...rgb: number[][]) => {
    const png = new PNG({ width: rgb.length, height: 1 });
    png.data.set(rgb.flatMap(c => [...c, 255]));
    return png;
  };
  const empty = pixels([0, 0, 0], [0, 0, 0]),
    clear = pixels([100, 100, 100], [100, 100, 100]);
  const mask = pixels([255, 0, 255], [0, 0, 0]); // body, then its cast shadow
  expect(courierBodyPixels(pixels([100, 100, 100], [0, 0, 0]), empty, clear, empty, mask, mask)).toEqual({ visible: 1, reference: 1 });
  expect(courierBodyPixels(pixels([0, 0, 0], [100, 100, 100]), empty, clear, empty, mask, empty)).toEqual({ visible: 0, reference: 1 }); // A shadow cannot hide a genuinely occluded body.
  expect(courierBodyPixels(clear, empty, clear, empty, empty, empty)).toEqual({ visible: 2, reference: 2 }); // Driven-vehicle reference.
  expect(courierBodyPixels(empty, empty, empty, empty, mask, mask)).toEqual({ visible: 1, reference: 1 }); // Fog/DOF does not occlude geometry.
  const colour = (rgb: number[][]) =>
    lookStats(
      rgb.flatMap(c => [...c, 255]),
      new Uint8Array(rgb.length * 4),
    );
  const red = colour([[255, 0, 0]]),
    cyan = colour([[0, 255, 255]]);
  expect(red.hueChroma).toBeGreaterThan(LOW_CHROMA);
  expect(cyan.hueChroma).toBeGreaterThan(LOW_CHROMA);
  expect(hueDistance(red.hue!, cyan.hue!)).toBe(180); // A genuine coherent colour change stays gated.
  const mixed = colour([
    [255, 0, 0],
    [0, 254, 254],
  ]);
  expect(mixed.chroma).toBeGreaterThan(0.9);
  expect(mixed.hueChroma).toBeLessThan(0.01);
  // Opposing hues have no stable aggregate angle; brightness/white checks still detect a white fallback.
  const white = colour([[255, 255, 255]]);
  expect(white.hueChroma).toBe(0);
  expect(white.whiteShare).toBe(1);
  expect(white.luma).toBeGreaterThan(red.luma);

  // Exact body selection retains low-contrast pixels and excludes a bright non-body pixel.
  const body = lookStats(pixels([50, 50, 50], [255, 255, 255]).data, pixels([50, 50, 50], [0, 0, 0]).data, mask.data);
  expect(body).toMatchObject({ pixels: 1, whiteShare: 0 });
  expect(body.luma).toBeCloseTo(50);
  expect(lookStats(pixels([50, 50, 50], [255, 255, 255]).data, null, mask.data)).toEqual(body);
  expect(lookStats(clear.data, null).pixels).toBe(0);
  const flash = lookStats(pixels([100, 100, 100], [0, 0, 0]).data, empty.data, mask.data);
  expect(flash.luma / body.luma).toBeGreaterThan(1.6); // A real body brightening remains a failure.
  expect(lookStats(pixels([255, 255, 255], [0, 0, 0]).data, empty.data, mask.data).whiteShare).toBe(1);
  const shape = (inside: (x: number, y: number) => boolean, painted = false) => {
    const png = new PNG({ width: 128, height: 128 });
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        const selected = inside(x, y),
          value = selected && (x + y) % 2 ? 220 : selected ? 0 : 100;
        png.data.set(painted ? [value, value, value, 255] : selected ? [255, 0, 255, 255] : [0, 0, 0, 255], (y * 128 + x) * 4);
      }
    return png;
  };
  const square = (x: number, y: number) => x >= 20 && x < 108 && y >= 20 && y < 108;
  const geometry = shape(square),
    painted = shape(square, true),
    rect = [0, 0, 1, 1];
  const compact = edgeNoise(painted.data, 128, 128, rect, geometry.data);
  expect(compact.silhouetteRoughness).toBeLessThan(15.5); // Paint perforations do not change the geometric outline.
  expect(compact.extremeEdgeShare).toBeGreaterThan(0.1); // Real black/white pixel noise is still measured on the normal frame.
  const spiky = shape((x, y) => x >= 20 && x < 108 && ((y >= 70 && y < 108) || (y >= 20 && y < 70 && x % 4 < 2)));
  expect(edgeNoise(painted.data, 128, 128, rect, spiky.data).silhouetteRoughness).toBeGreaterThan(15.5);
  expect(edgeNoise(painted.data, 128, 128, rect, new Uint8Array(128 * 128 * 4)).silhouetteRoughness).toBe(Infinity);
});

test('registered level combat policies preserve their distinct targeting and weapon rules', () => {
  const ally = { drawn: true, hp: 100, corpse: false } as Body;
  const eyes = { step: 'retreat', objective: 'cover the rear' } as Eyes;
  expect(canCoverUnarmed(eyes, ally, false)).toBe(true);
  expect(canCoverUnarmed({ ...eyes, objective: '' }, ally, false)).toBe(false);
  expect(canCoverUnarmed({ ...eyes, objective: '' }, ally, true)).toBe(true);
  expect(canCoverUnarmed(eyes, { ...ally, drawn: false }, true)).toBe(false);
  const walker = { max: 100, hp: 100, drawn: true, d: 1 } as Body;
  const boss = { max: 1000, hp: 1000, drawn: true, d: 5 } as Body;
  const decide = (step: string) =>
    levelScript('L10').combat.decide({
      eyes: { ...eyes, step, player: { current: 'weapon.handgun' } as Eyes['player'], enemies: [walker, boss], allies: [] },
      lostTime: false,
      eligible: () => true,
    });
  expect(decide('mega').target).toBe(boss);
  expect(decide('hold').target).toBe(walker);
  try {
    vi.stubEnv('PLAYTEST_L5_LOUD', '0');
    const select = (weapons: string[], emptyWeapons: string[], nearestEnemy: number) =>
      levelScript('L5').combat.equipment({
        weapons,
        emptyWeapons,
        nearestEnemy,
        requested: undefined,
        crowd: undefined,
        closeThreat: false,
      });
    expect(select(['weapon.fire-axe', 'weapon.shotgun'], [], 2)).toBe('weapon.fire-axe');
    vi.stubEnv('PLAYTEST_L5_LOUD', '1');
    expect(select(['weapon.fire-axe', 'weapon.shotgun'], [], 2)).toBe('weapon.shotgun');
    expect(select(['weapon.fire-axe', 'weapon.shotgun'], [], 8)).toBe('weapon.fire-axe');
  } finally {
    vi.unstubAllEnvs();
  }
});

test('retreat combat policy releases a held physical aim before yielding to navigation', async () => {
  const { createSessionCombat } = await import('../../tools/playtest/fight');
  const up = vi.fn(async () => {});
  const combat = createSessionCombat({
    page: { mouse: { up } },
    press: async () => {},
    keysDown: new Set<string>(),
    policy: (level: string | null) => levelScript(level).combat,
    o: { routeOnly: false },
  } as unknown as import('../../tools/playtest/fight').SessionCombatContext);
  combat.aimHeld = 37;
  expect(await combat.fight({ level: 'L4', step: 'hide' } as Eyes)).toBe(false);
  expect(up).toHaveBeenCalledTimes(1);
  expect(combat.aimHeld).toBeNull();
});

test('crowd weapon timing belongs to each playtest session', () => {
  const first = levelScript('L6').combat.fork(),
    second = levelScript('L6').combat.fork();
  const eyes = { player: { weapons: ['weapon.fire-axe'] }, enemies: [{ d: 1 }, { d: 1 }, { d: 1 }] } as Eyes;
  expect(first.observeEquipment(eyes, 100)).toBe('weapon.fire-axe');
  const clear = { ...eyes, enemies: [] };
  expect(first.observeEquipment(clear, 101)).toBe('weapon.fire-axe');
  expect(second.observeEquipment(clear, 101)).toBeUndefined();
  expect(first.observeEquipment(clear, 751)).toBeUndefined();
});

test('visible shotgun approach uses the level navigation policy and physical screen movement', async () => {
  const walkTowardScreenPoint = vi.fn(async () => {});
  const hold = vi.fn(async () => {});
  const eyes = {
    step: 'emerge',
    player: { weapons: [] },
    weaponPickups: [{ action: 'weapon.shotgun', screen: { x: 450, y: 280 } }],
  } as unknown as Eyes;
  expect(
    await levelScript('L5').navigation.act({ phase: 'approach', eyes, services: { log: () => {}, walkTowardScreenPoint, hold } }),
  ).toBe(true);
  expect(walkTowardScreenPoint).toHaveBeenCalledWith(450, 280);
  expect(hold).toHaveBeenCalledWith(200);
});

test('companion probes serialize independently and preserve alarm and survivor precedence', async () => {
  const { runInNewContext } = await import('node:vm');
  const { companionProbeScript } = await import('../../tools/playtest/level-scripts');
  const browser = {} as Pick<Window, '__playtestCompanion'>;
  runInNewContext(companionProbeScript, { window: browser });
  const first = { alarm: { key: 'first', until: 10 }, survivors: [{ id: 7, status: 'following' }] };
  const second = { alarm: { key: 'second', until: 20 }, survivors: [{ id: 9, status: 'following' }] };
  const state = { l5: first, l6: second };
  const world = { systems: { missions: { state } } } as unknown as import('../../src/sim/root/SimWorld').SimWorld;
  expect(browser.__playtestCompanion(world)).toEqual({ alarm: first.alarm, survivors: first.survivors });
  delete (state as Partial<typeof state>).l5;
  expect(browser.__playtestCompanion(world)).toEqual({ alarm: second.alarm, survivors: second.survivors });
  delete (state as Partial<typeof state>).l6;
  expect(browser.__playtestCompanion(world)).toEqual({ alarm: undefined, survivors: undefined });
});

test('playtest stuck detection: a HUD retarget under the same line (find walked past → far destination) restarts "nearer", it earns nothing', () => {
  const farm = (t: number, x: number, distance: number): ProgressSample =>
    sample(t, {
      context: 'L10|farmstead',
      text: `Find a way through the farms · ${distance} m`,
      distance,
      player: { x, z: -34 },
      marker: { x: 1857, z: 25 },
    });
  // pd-L10 2026-12-15: 60 m to a weapon find, she walks past it, the ring moves on to cure-military 400 m east; she keeps walking at it.
  const walker = new PlaytestProgress();
  walker.update(farm(0, 1364, 60));
  for (let t = 1; t <= 10; t++) walker.update(farm(t, 1364 + t * 4.5, 60 - t * 4.5));
  walker.update(farm(11, 1414, 440));
  for (let t = 12; t <= 60; t++) expect(walker.update(farm(t, 1414 + (t - 11) * 4.5, 440 - (t - 11) * 4.5)).seconds).toBeLessThan(2);
  // The same retarget with a courier who then stands still is still a stall.
  const idle = new PlaytestProgress();
  idle.update(farm(0, 1364, 10));
  idle.update(farm(1, 1366, 440));
  expect(idle.update(farm(30, 1366, 440)).seconds).toBeGreaterThan(25);
  // A HUD flip-flopping between the near find and the far destination is not progress: every jump, up or down, earns nothing.
  const flip = new PlaytestProgress();
  flip.update(farm(0, 1366, 60));
  for (let t = 1; t <= 30; t++) flip.update(farm(t, 1366, t % 2 ? 440 : 60));
  expect(flip.update(farm(31, 1366, 440)).seconds).toBeGreaterThan(25);
});

test('playtest stuck detection: a ticking " · m:ss" countdown is progress, a frozen one stalls; it is not part of the line', () => {
  const at = (t: number, count: string): ProgressSample =>
    sample(t, {
      context: 'L10|research',
      text: `Hear Dr. Voss out · ${count}`,
      distance: null,
      player: { x: 2699, z: 66 },
      marker: { x: 2699, z: 66 },
    });
  const briefing = new PlaytestProgress();
  briefing.update(at(0, '0:37'));
  for (let t = 1; t <= 36; t++) expect(briefing.update(at(t, `0:${String(37 - t).padStart(2, '0')}`)).seconds).toBe(0);
  const frozen = new PlaytestProgress();
  frozen.update(at(0, '1:05'));
  frozen.update(at(1, '1:04'));
  expect(frozen.update(at(30, '1:04')).seconds).toBe(29);
});
