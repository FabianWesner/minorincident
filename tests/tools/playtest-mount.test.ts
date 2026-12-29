/** g-driver-bike (pre-deploy QA 2026-12-15, verbatim): "the run you asked for from cure-complex never left the start. That
 * checkpoint puts the courier on the cargo bike, and the playtest driver steers with walking keys, so it sat stuck at
 * 'Install the cure · 315 m' for the whole session." The driver now rides bikes with their own controls and gets off/on. */
import { expect, test } from 'vitest';
import type { Page } from 'playwright';
import type { Eyes } from '../../tools/playtest/eyes';
import { ordinaryNavigationPolicy } from '../../tools/playtest/navigation-policy';
import { MountRider, dismountNearM, noGoalMs, remountGiveUpMs, stallMs, threatMs } from '../../tools/playtest/mount-policy';
import { createMountDriver, objectivePrompt } from '../../tools/playtest/mount-input';

const ring = { x: 4006.5, z: -39 };
const mounted = (over: Partial<Parameters<MountRider['mounted']>[0]> = {}) => ({
  nowMs: 0,
  speed: 0,
  ring,
  ringDist: 312,
  interaction: false,
  enemyDistances: [],
  ...over,
});

test('a far objective is ridden, not walked', () => {
  const r = new MountRider();
  expect(r.mounted(mounted())).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: 5_000, ringDist: 280, speed: 9 }))).toEqual({ action: 'ride' });
});

test('she gets off for the last metres and for the objective prompt', () => {
  const r = new MountRider();
  expect(r.mounted(mounted({ ringDist: dismountNearM + 0.5 }))).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: 100, ringDist: dismountNearM - 0.5 }))).toEqual({ action: 'dismount', reason: 'near-goal' });
  expect(new MountRider().mounted(mounted({ ringDist: 10, interaction: true }))).toEqual({ action: 'dismount', reason: 'interaction' });
});

test('no headway for the stall window gets her off; progress keeps her riding', () => {
  const r = new MountRider();
  r.mounted(mounted());
  expect(r.mounted(mounted({ nowMs: stallMs - 1, ringDist: 311 }))).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: stallMs, ringDist: 311 }))).toEqual({ action: 'dismount', reason: 'stalled' });
  const moving = new MountRider();
  for (let t = 0; t <= 3 * stallMs; t += 1_000) expect(moving.mounted(mounted({ nowMs: t, ringDist: 312 - t / 500 }))?.action).toBe('ride');
});

test('a new objective restarts the stall clock', () => {
  const r = new MountRider();
  r.mounted(mounted());
  const next = { x: 3000, z: 40 };
  expect(r.mounted(mounted({ nowMs: stallMs, ring: next, ringDist: 600 }))).toEqual({ action: 'ride' });
});

test('a stopped bike with an infected at the wheel is fought on foot; riding past one is not', () => {
  const r = new MountRider();
  expect(r.mounted(mounted({ speed: 9, enemyDistances: [3] }))).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: 100, speed: 0.4, enemyDistances: [3] }))).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: 100 + threatMs, speed: 0.4, enemyDistances: [3] }))).toEqual({ action: 'dismount', reason: 'threat' });
});

test('no objective marker for a while gets her off so the on-foot search can look', () => {
  const r = new MountRider();
  expect(r.mounted(mounted({ ring: null, ringDist: null }))).toEqual({ action: 'ride' });
  expect(r.mounted(mounted({ nowMs: noGoalMs, ring: null, ringDist: null }))).toEqual({ action: 'dismount', reason: 'no-goal' });
});

const foot = (over: Partial<Parameters<MountRider['onFoot']>[0]> = {}) => ({
  nowMs: 0,
  ring,
  ringDist: 312,
  enemyDistances: [],
  parked: { id: 9, x: 3700, z: -25, d: 4, fallen: false },
  ...over,
});

test('after fighting off a blocking crowd she walks back to the bike and gets on', () => {
  const r = new MountRider();
  r.mounted(mounted({ speed: 0, enemyDistances: [2] }));
  r.mounted(mounted({ nowMs: threatMs, speed: 0, enemyDistances: [2] }));
  expect(r.onFoot(foot({ enemyDistances: [5] }))).toBeNull();
  expect(r.onFoot(foot({ nowMs: 1_000 }))).toEqual({ action: 'walk-to-mount', mount: { id: 9, x: 3700, z: -25 } });
  expect(r.onFoot(foot({ nowMs: 2_000, parked: { id: 9, x: 3700, z: -25, d: 1, fallen: false } }))).toEqual({
    action: 'mount',
    mount: { id: 9, x: 3700, z: -25 },
  });
});

test('knocked off (no dismount of ours) counts as a ride to resume', () => {
  const r = new MountRider();
  r.mounted(mounted());
  expect(r.onFoot(foot())?.action).toBe('walk-to-mount');
});

test('after getting off at the goal, a stall or an interaction she finishes that objective on foot', () => {
  for (const over of [{ ringDist: 5 }, { interaction: true, ringDist: 10 }]) {
    const r = new MountRider();
    r.mounted(mounted(over));
    expect(r.onFoot(foot({ ringDist: 200 }))).toBeNull();
  }
  const stalled = new MountRider();
  stalled.mounted(mounted());
  stalled.mounted(mounted({ nowMs: stallMs }));
  expect(stalled.onFoot(foot())).toBeNull();
  // The next long objective elsewhere: back on the bike.
  expect(
    stalled.onFoot(foot({ ring: { x: 3400, z: 200 }, ringDist: 374, parked: { id: 9, x: 3700, z: -25, d: 3, fallen: false } }))?.action,
  ).toBe('walk-to-mount');
});

test('no remount for a short stretch, a big detour, nearby infected, or a bike she cannot reach', () => {
  const knocked = () => {
    const r = new MountRider();
    r.mounted(mounted());
    return r;
  };
  expect(knocked().onFoot(foot({ ringDist: 30 }))).toBeNull();
  expect(knocked().onFoot(foot({ enemyDistances: [8] }))).toBeNull();
  // Bike 14 m behind her on a 200 m stretch: a 28 m detour.
  expect(knocked().onFoot(foot({ parked: { id: 9, x: 3681, z: -25, d: 14, fallen: false }, ringDist: 312 }))).toBeNull();
  const r = knocked();
  expect(r.onFoot(foot())?.action).toBe('walk-to-mount');
  expect(r.onFoot(foot({ nowMs: remountGiveUpMs }))).toBeNull();
  expect(r.onFoot(foot({ nowMs: remountGiveUpMs + 1_000 }))).toBeNull();
});

test('objective prompts exclude the bike’s own get on/off and side pushes', () => {
  expect(objectivePrompt('Install the cure (E)', 6)).toBe(true);
  expect(objectivePrompt('Get off', 6)).toBe(false);
  expect(objectivePrompt('Push dumpster', 6)).toBe(false);
  expect(objectivePrompt('Install the cure (E)', 40)).toBe(false);
});

function fakeSession() {
  const keys: string[][] = [],
    taps: string[] = [],
    logs: object[] = [];
  const keysDown = new Set<string>();
  const page = {
    evaluate: async (_fn: unknown, goal: { x: number; z: number }) => (goal && 'x' in goal ? { x: goal.x, z: goal.z } : null),
    keyboard: { down: async (k: string) => void taps.push(`down:${k}`), up: async (k: string) => void taps.push(`up:${k}`) },
  } as unknown as Page;
  const driver = createMountDriver({
    page,
    keysDown,
    navigationPolicies: () => ordinaryNavigationPolicy,
    press: async k => void keys.push([...k]),
    hold: async () => undefined,
    wasdToward: () => ['KeyD', 'KeyS'],
    log: entry => void logs.push(entry),
    assist: (what, data) => void logs.push({ assist: what, ...data }),
    drive: async () => {
      throw new Error('car driver must not steer a bike');
    },
  });
  return { driver, keys, taps, logs };
}
const eyes = (over: Partial<Eyes>): Eyes =>
  ({
    level: 'L10',
    tick: 47390,
    prompt: '',
    enemies: [],
    view: { w: 1280, h: 720 },
    player: { x: 3695, z: -25.1, y: 0, hp: 100, max: 100, riding: true, weapons: [], current: null },
    driving: null,
    ...over,
  }) as Eyes;

test('cure-complex: mounted on the motorbike the driver opens the throttle instead of walking keys', async () => {
  const { driver, keys, logs } = fakeSession();
  const e = eyes({ mount: { id: 7, kind: 'motorbike', x: 3695, z: -25.1, heading: 0, speed: 0 } });
  expect(await driver.ride(e, { ...ring }, 312)).toBe(true);
  expect(keys.at(-1)).toEqual(['KeyW']);
  expect(logs).toContainEqual(expect.objectContaining({ assist: 'mount-route', mount: 'motorbike' }));
  // Moving east along the route: it keeps throttle on and steers with A/D only.
  for (let i = 1; i <= 12; i++)
    await driver.ride(
      eyes({ mount: { id: 7, kind: 'motorbike', x: 3695 + i * 1.2, z: -25.1, heading: 0, speed: 9 } }),
      { ...ring },
      312 - i,
    );
  expect(keys.slice(1).every(k => k.includes('KeyW') && !k.includes('KeyS'))).toBe(true);
});

test('near the ring the driver presses E to get off; on foot it leaves movement to the walking driver', async () => {
  const { driver, taps, logs } = fakeSession();
  const e = eyes({ mount: { id: 7, kind: 'motorbike', x: 4000, z: -38, heading: 0, speed: 3 } });
  expect(await driver.ride(e, { ...ring }, 6.6)).toBe(true);
  expect(taps).toEqual(['down:KeyE', 'up:KeyE']);
  expect(logs).toContainEqual(expect.objectContaining({ dismount: 'near-goal' }));
  const walking = eyes({ mount: null, parkedMount: { id: 7, kind: 'motorbike', x: 4000, z: -38, d: 2, fallen: false } });
  expect(await driver.ride(walking, { ...ring }, 6)).toBe(false);
  expect(await driver.vehicleOrRemount(walking, { ...ring }, 6, { assists: 0 })).toBe(false);
});

test('bike steering: D turns toward a goal on the +z side of an eastbound heading, A toward -z, with no sign flipping', async () => {
  for (const [goalZ, key] of [
    [60, 'KeyD'],
    [-60, 'KeyA'],
  ] as const) {
    const { driver, keys, logs } = fakeSession();
    const goal = { x: 3720, z: goalZ };
    // The route point is the ring itself here.
    for (let i = 0; i < 10; i++)
      await driver.ride(eyes({ mount: { id: 7, kind: 'motorbike', x: 3695 + i * 1.5, z: -25, heading: 0, speed: 9 } }), goal, 100);
    expect(keys.slice(2).every(k => k.includes('KeyW') && k.includes(key))).toBe(true);
    expect(logs.some(l => 'steerSign' in l)).toBe(false);
  }
});
