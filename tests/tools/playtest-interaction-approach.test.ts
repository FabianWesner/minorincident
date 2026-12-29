/** g-l10-console driver gaps (pre-deploy QA 2026-12-15): at the L10 console the driver fought 3.4 m from a 2 m activation
 * radius and pressed E there for 14 deaths; after the `--checkpoint cure-complex` restore it re-pressed one weapon shortcut
 * for 300 s and never walked. */
import { afterEach, expect, test } from 'vitest';
import type { Page } from 'playwright';
import {
  InteractionApproach,
  WeaponSwitchGuard,
  approachBackoffMs,
  approachGiveUpMs,
  approachRangeM,
  markerInteraction,
  releaseUiFocus,
  switchBlockMs,
} from '../../tools/playtest/interaction-approach';

const g = globalThis as { window?: unknown; document?: unknown };
const page = { evaluate: async <A, R>(fn: (arg: A) => R, arg: A) => fn(arg) } as unknown as Page;
afterEach(() => {
  delete g.window;
  delete g.document;
});

test('an E objective is approached until inside its activation radius, then E is pressed there', () => {
  const a = new InteractionApproach();
  const at = (ringDist: number | null, nowMs: number, needsInteraction = true) => a.decide({ ringDist, radius: 2, needsInteraction, nowMs });
  // The console run: 3.44 m from a 2 m radius is not close enough to press.
  expect(at(3.44, 0)).toBe('approach');
  expect(at(2.2, 100)).toBe('approach');
  expect(at(1.4, 200)).toBe('press');
  // Farther than the approach range is ordinary navigation; no E objective, no approach.
  expect(at(approachRangeM + 1, 300)).toBeNull();
  expect(at(3, 400, false)).toBeNull();
  expect(at(null, 500)).toBeNull();
});

test('a blocked approach backs off for a while, then tries again', () => {
  const a = new InteractionApproach();
  const at = (ringDist: number, nowMs: number) => a.decide({ ringDist, radius: 2, needsInteraction: true, nowMs });
  expect(at(3.4, 0)).toBe('approach');
  expect(at(3.4, approachGiveUpMs - 1)).toBe('approach');
  expect(at(3.4, approachGiveUpMs + 1)).toBeNull();
  expect(at(3.4, approachGiveUpMs + approachBackoffMs - 1)).toBeNull();
  expect(at(3.4, approachGiveUpMs + approachBackoffMs + 2)).toBe('approach');
  // Headway resets the give-up clock.
  const b = new InteractionApproach();
  expect(b.decide({ ringDist: 6, radius: 2, needsInteraction: true, nowMs: 0 })).toBe('approach');
  expect(b.decide({ ringDist: 4, radius: 2, needsInteraction: true, nowMs: approachGiveUpMs - 100 })).toBe('approach');
  expect(b.decide({ ringDist: 4, radius: 2, needsInteraction: true, nowMs: approachGiveUpMs + 500 })).toBe('approach');
});

test('a weapon shortcut that never takes is left alone after three presses, so the loop reaches navigation', () => {
  const s = new WeaponSwitchGuard();
  expect(s.allow('weapon.rocket-launcher', 0)).toBe(true);
  expect(s.attempt('weapon.rocket-launcher', 0)).toBe('press');
  expect(s.attempt('weapon.rocket-launcher', 300)).toBe('press');
  expect(s.attempt('weapon.rocket-launcher', 600)).toBe('ignored');
  expect(s.allow('weapon.rocket-launcher', 600 + switchBlockMs - 1)).toBe(false);
  expect(s.allow('weapon.handgun', 700)).toBe(true);
  expect(s.allow('weapon.rocket-launcher', 600 + switchBlockMs)).toBe(true);
  // Presses far apart are separate tries; a switch that took clears the count.
  const t = new WeaponSwitchGuard();
  expect(t.attempt('weapon.shotgun', 0)).toBe('press');
  expect(t.attempt('weapon.shotgun', 10_000)).toBe('press');
  expect(t.attempt('weapon.shotgun', 10_300)).toBe('press');
  t.switched('weapon.shotgun');
  expect(t.attempt('weapon.shotgun', 10_600)).toBe('press');
});

test('the interaction anchor reads the active step: its radius and whether it completes by E', async () => {
  const steps = [
    { id: 'install', type: 'interact', anchor: 'cure-install' },
    { id: 'hold', type: 'custom', anchor: 'cure-console' },
  ];
  const mission = (active: string) => ({
    def: { steps },
    state: { steps: Object.fromEntries(steps.map(s => [s.id, { status: s.id === active ? 'active' : 'pending' }])) },
    anchor: (name: string) => ({ 'cure-install': { x: 1, z: 2, radius: 2.5 }, 'cure-console': { x: 0, z: 0, radius: 2 } })[name],
  });
  g.window = { __SCENE__: { game: { world: { systems: { missions: mission('install') } } } } };
  expect(await markerInteraction(page, false)).toEqual({ radius: 2.5, interact: true });
  g.window = { __SCENE__: { game: { world: { systems: { missions: mission('hold') } } } } };
  expect(await markerInteraction(page, false)).toEqual({ radius: 2, interact: false });
  expect(await markerInteraction(page, true)).toEqual({ radius: 2, interact: false });
});

test('a menu control that kept focus during play is blurred; nothing else is touched', async () => {
  let blurred = 0;
  const control = (match: boolean) => ({
    tagName: 'BUTTON',
    dataset: { testid: 'level-L10' },
    textContent: 'Level 10',
    closest: () => (match ? {} : null),
    blur: () => blurred++,
  });
  const body = {};
  const set = (active: unknown, phase: string) => {
    g.document = { activeElement: active, body };
    g.window = { __SS__: { missions: { state: () => ({ phase }) } } };
  };
  set(control(true), 'playing');
  expect(await releaseUiFocus(page)).toBe('button[level-L10] "Level 10"');
  expect(blurred).toBe(1);
  set(control(true), 'retry');
  expect(await releaseUiFocus(page)).toBeNull();
  set(control(false), 'playing');
  expect(await releaseUiFocus(page)).toBeNull();
  set(body, 'playing');
  expect(await releaseUiFocus(page)).toBeNull();
  expect(blurred).toBe(1);
});
