/** Two driver guards found at the L10 console (g-l10-console, pre-deploy QA 2026-12-15):
 * - Interaction targets count E only inside their activation radius (the dispersal console: 2 m). The driver fought the pack
 *   3.4 m from it and pressed E there for 14 deaths. `InteractionApproach` walks in before fighting, then holds E.
 * - After the `--checkpoint cure-complex` restore the driver re-pressed one weapon shortcut every 300 ms for 300 s; the switch
 *   never took, and the `continue` after each press starved navigation (the courier never moved). `WeaponSwitchGuard` stops
 *   retrying an ignored switch so the run moves on, and the session then releases stray UI focus. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import { weaponKey } from '../../src/data/weaponKeys';

/** Aim this far inside the activation radius (a body in the way still leaves her inside). */
export const approachInside = 0.75;
/** Closer than this the approach takes priority over fighting; farther away ordinary navigation owns the walk. */
export const approachRangeM = 8;
/** An approach that makes no headway for this long backs off (bodies on the spot), then tries again. */
export const approachGiveUpMs = 6000;
export const approachBackoffMs = 5000;

export interface ApproachInput {
  /** Distance to the live objective's interaction anchor (null when unknown). */
  ringDist: number | null;
  /** The anchor's activation radius in metres. */
  radius: number;
  /** The active objective is completed by E at its anchor. */
  needsInteraction: boolean;
  nowMs: number;
}
export type ApproachDecision = 'approach' | 'press' | null;

export class InteractionApproach {
  private since: number | null = null;
  private best = Infinity;
  private backoffUntil = 0;
  decide(i: ApproachInput): ApproachDecision {
    if (!i.needsInteraction || i.ringDist === null || i.nowMs < this.backoffUntil || !(i.radius > 0)) return this.reset(null);
    if (i.ringDist <= i.radius * approachInside) return this.reset('press');
    if (i.ringDist > approachRangeM) return this.reset(null);
    if (this.since === null || i.ringDist < this.best - 0.3) {
      this.since = i.nowMs;
      this.best = Math.min(this.best, i.ringDist);
    }
    if (i.nowMs - this.since > approachGiveUpMs) {
      this.backoffUntil = i.nowMs + approachBackoffMs;
      return this.reset(null);
    }
    return 'approach';
  }
  private reset(decision: ApproachDecision): ApproachDecision {
    this.since = null;
    this.best = Infinity;
    return decision;
  }
}

/** Attempts of one shortcut before it counts as ignored, the window they must fall in, and how long it is then left alone. */
export const switchAttempts = 3;
export const switchWindowMs = 6000;
export const switchBlockMs = 15000;

export class WeaponSwitchGuard {
  private readonly tries = new Map<string, { count: number; first: number }>();
  private readonly blocked = new Map<string, number>();
  /** May the driver press this weapon's shortcut now? */
  allow(weapon: string, nowMs: number): boolean {
    return (this.blocked.get(weapon) ?? 0) <= nowMs;
  }
  /** Records one press; 'ignored' when it is the third within the window without the weapon becoming current. */
  attempt(weapon: string, nowMs: number): 'press' | 'ignored' {
    const t = this.tries.get(weapon);
    const entry = t && nowMs - t.first <= switchWindowMs ? { count: t.count + 1, first: t.first } : { count: 1, first: nowMs };
    if (entry.count >= switchAttempts) {
      this.tries.delete(weapon);
      this.blocked.set(weapon, nowMs + switchBlockMs);
      return 'ignored';
    }
    this.tries.set(weapon, entry);
    return 'press';
  }
  /** The weapon is current: forget its attempts. */
  switched(weapon: string): void {
    this.tries.delete(weapon);
    this.blocked.delete(weapon);
  }
}

/** The active objective's interaction anchor: activation radius and whether the step completes by E there. Strict
 * (player-visible) runs do not read the mission and use the smallest authored interaction radius. */
export async function markerInteraction(page: Page, strict: boolean): Promise<{ radius: number; interact: boolean }> {
  if (strict) return { radius: 2, interact: false };
  return page.evaluate(() => {
    const m = window.__SCENE__?.game?.world.systems.missions;
    const step = m?.def.steps.find(s => m.state.steps[s.id]?.status === 'active');
    const anchor = step && m?.anchor(step.anchor);
    return { radius: anchor?.radius ?? 2, interact: step?.type === 'interact' };
  });
}

/** A menu control that kept focus while the level plays swallows every key (`Keyboard` ignores keys aimed at buttons and dialogs).
 * A player clicks into the game; the driver blurs that control instead and reports what it was. */
export async function releaseUiFocus(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return null;
    if (window.__SS__?.missions.state()?.phase !== 'playing') return null;
    if (!active.closest('input, textarea, select, button, [role=dialog], [contenteditable], [data-menu-screen]')) return null;
    const what = `${active.tagName.toLowerCase()}${active.dataset.testid ? `[${active.dataset.testid}]` : ''} "${(active.textContent ?? '').trim().slice(0, 40)}"`;
    active.blur();
    return what;
  });
}

/** One session step of the approach: walks in (WASD toward the anchor) or holds E inside the radius. True when it acted. */
export async function approachInteraction(
  approach: InteractionApproach,
  e: Eyes,
  ring: { x: number; y: number; z: number } | null,
  ringDist: number | null,
  consoleAction: boolean,
  state: { lastE: number; navLog: number },
  s: {
    page: Page;
    visibleOnly: boolean;
    press(keys: string[]): Promise<void>;
    releaseAim(): Promise<void>;
    hold(ms: number): Promise<unknown>;
    wasdToward(e: Eyes, x: number, y: number): string[];
    log(entry: object): void;
  },
): Promise<boolean> {
  const near = !!ring && !!e.player && !e.driving && ringDist !== null && ringDist <= approachRangeM;
  const target = near ? await markerInteraction(s.page, s.visibleOnly) : null;
  const decision = approach.decide({
    ringDist: target ? ringDist : null,
    radius: target?.radius ?? 0,
    needsInteraction: !!target && (target.interact || consoleAction),
    nowMs: Date.now(),
  });
  if (decision === 'approach' && ring && e.player) {
    const p = { x: e.player.x, z: e.player.z };
    const [to, from] = await s.page.evaluate(
      ({ ring, p }) => [window.__SS__!.input.project(ring, 'player'), window.__SS__!.input.project(p, 'player')],
      { ring, p },
    );
    await s.releaseAim();
    await s.press(s.wasdToward(e, e.view.w / 2 + to.x - from.x, e.view.h / 2 + to.y - from.y));
    await s.hold(250);
    if (Date.now() - state.navLog > 3000) {
      state.navLog = Date.now();
      s.log({ interactionApproach: { at: { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }, ring, radius: target?.radius }, tick: e.tick });
    }
    return true;
  }
  if (decision === 'press' && Date.now() - state.lastE > 1500) {
    state.lastE = Date.now();
    await s.press([]);
    await s.releaseAim();
    await s.page.keyboard.down('KeyE');
    await s.hold(900);
    await s.page.keyboard.up('KeyE');
    s.log({ interactionPress: { ringDist: +(ringDist ?? 0).toFixed(2), radius: target?.radius }, tick: e.tick });
    return true;
  }
  return false;
}

/** Presses the shortcut of the weapon the combat policy wants (true: pressed, the loop re-observes). A shortcut that never
 * takes is left alone for a while, with any stray menu focus released, so the loop reaches fighting and navigation. */
export async function switchWeapon(
  guard: WeaponSwitchGuard,
  e: Eyes,
  weapon: string,
  s: { page: Page; press(keys: string[]): Promise<void>; releaseAim(): Promise<void>; hold(ms: number): Promise<unknown>; log(entry: object): void },
): Promise<boolean> {
  const shortcut = weaponKey(weapon);
  if (e.player?.current === weapon) guard.switched(weapon);
  if (!shortcut || e.player?.current === weapon || !guard.allow(weapon, Date.now())) return false;
  if (guard.attempt(weapon, Date.now()) === 'ignored') {
    const focus = await releaseUiFocus(s.page);
    s.log({ weaponSwitchIgnored: weapon, current: e.player?.current, releasedFocus: focus, level: e.level, tick: e.tick });
    return false;
  }
  await s.press([]);
  await s.releaseAim();
  if (shortcut <= 10) await s.page.keyboard.press(`Digit${shortcut === 10 ? 0 : shortcut}`);
  else await s.page.getByTestId(`weapon-rack-${weapon}`).click();
  await s.hold(300);
  s.log({ selectedCarriedWeapon: weapon, level: e.level, tick: e.tick });
  return true;
}
