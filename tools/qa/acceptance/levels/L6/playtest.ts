/** Owns the L6 decisions and observations used by real-input playtest sessions. */
import { holdPhases } from './browser';
import { assertRenderedBodies } from '../../../../playtest/startup';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { markerWalkKeys } from '../../../../playtest/input';
import { fistsRetreatAttack } from '../../../../playtest/combat';
import type { Game } from '../../../../../src/game/Game';
import type { Page } from 'playwright';
import { visibleGroupCentre, type Body, type Eyes } from '../../../../playtest/eyes';

/** Selects visible attackers threatening the L6 survivor group. */
export function visibleGroupThreat(e: Eyes, ok: (body: Body) => boolean): Body | null {
  return e.step !== 'shelter'
    ? e.enemies
        .filter(b => b.drawn && b.hp > 0 && b.d <= 22 && ok(b))
        .sort(
          (a, b) =>
            Number(
              e.allies.some(s => s.drawn && s.hp > 0 && !s.corpse && s.kind !== 'companion' && Math.hypot(s.x - b.x, s.z - b.z) < 1.6),
            ) -
              Number(
                e.allies.some(s => s.drawn && s.hp > 0 && !s.corpse && s.kind !== 'companion' && Math.hypot(s.x - a.x, s.z - a.z) < 1.6),
              ) || a.d - b.d,
        )[0]
    : null;
}

/** The shelter fight covers threats approaching the survivor group. */
export const combatReach = (): number => 22;
export const allyThreatReach = 22;

/** Uses the carried axe against a close crowd and switches back to the gun at range. */
export async function fightCrowd(
  e: Eyes,
  threat: Body,
  now: number,
  ctx: {
    page: Page;
    state: { crowdUntil: number; lastCrowdKick: number };
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    awayKeys: (eyes: Eyes, body: Body) => string[];
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, releaseAim, press, awayKeys, hold, log } = ctx;
  if (e.player?.weapons.includes('weapon.fire-axe') && (e.enemies.filter(b => b.d < 1.8).length >= 3 || now < state.crowdUntil)) {
    // The carried LEFT axe covers a close crowd while the courier keeps retreating. J is its shipped binding.
    if (e.enemies.filter(b => b.d < 1.8).length >= 3) state.crowdUntil = now + 650;
    await releaseAim();
    const retreat = awayKeys(e, threat);
    if (now - state.lastCrowdKick > 750) {
      await page.mouse.move(threat.screen.x, threat.screen.y);
      await press([...retreat, 'KeyJ']);
      await hold(180);
      state.lastCrowdKick = now;
      log({ crowdAxe: e.tick, enemies: e.enemies.filter(b => b.d < 3).length });
    }
    await press(retreat);
    return true;
  }
  if (e.player?.current === 'weapon.fire-axe' && e.player.weapons.includes('weapon.army-mg') && threat.d > 3) {
    // J selects the LEFT axe. Use the shipped RIGHT binding to return to the carried gun at range.
    await releaseAim();
    await page.mouse.move(threat.screen.x, threat.screen.y);
    await press(['KeyK']);
    await hold(60);
    await press([]);
    return true;
  }
  return false;
}

/** Captures the L6 shield break and gate prompt when visible. */
export async function captureShield(
  eyes: Eyes,
  ctx: {
    page: Page;
    l6ShieldPhotos: Set<number>;
    gatePhoto: boolean;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, l6ShieldPhotos, capture, log } = ctx;
  let { gatePhoto } = ctx;
  if (
    process.env.PLAYTEST_L6_SHIELD_CAPTURES === '1' &&
    eyes.phase === 'playing' &&
    eyes.player &&
    eyes.player.x > 50 &&
    eyes.player.x < 115 &&
    l6ShieldPhotos.size < 2
  ) {
    const hit = await page.evaluate(() =>
      window
        .__SS__!.events()
        .filter(e => e.type === 'combat.hit' && e.sourceId === 1 && e.shieldBreak)
        .at(-1),
    );
    if (hit && eyes.tick - hit.tick < 60 && !l6ShieldPhotos.has(hit.tick)) {
      l6ShieldPhotos.add(hit.tick);
      await capture(`L6-shield-break-t${hit.tick}`);
    }
  }
  if (process.env.PLAYTEST_L6_SHIELD_CAPTURES === '1' && !gatePhoto && eyes.player && eyes.player.x > 85 && eyes.player.x < 110) {
    const prompt = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-testid=interaction-prompt]');
      return panel && !panel.hidden && panel.innerText.includes('E or click') ? panel.innerText : null;
    });
    if (prompt) {
      gatePhoto = true;
      log({ l6GatePrompt: { tick: eyes.tick, text: prompt } });
      await capture(`L6-gate90-prompt-t${eyes.tick}`);
    }
  }
  return gatePhoto;
}

/** Captures the L6 rail escape stages while preserving pause and camera state. */
export async function captureRail(
  eyes: Eyes,
  ctx: {
    page: Page;
    quality: string;
    zoom: number;
    l6RailCaptures: Set<string>;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    capture: (name: string) => Promise<string>;
    log: (entry: object) => void;
  },
): Promise<void> {
  const { page, quality, zoom, l6RailCaptures, press, releaseAim, capture, log } = ctx;
  if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1' && !eyes.loading) {
    const escape = await page.evaluate(() => {
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
        m = w.systems.missions!.state,
        s = m.l6!;
      return {
        pending: (window as unknown as { __qaL6Photo?: { stage: string } }).__qaL6Photo,
        tick: w.tick,
        phase: m.phase,
        caption: m.subtitle?.text,
        out: s.survivors
          .filter(r => r.status === 'out')
          .map(r => {
            const e = w.entities.get(r.id)!;
            return { id: r.id, hidden: !!e.hidden, ...e.transform };
          }),
      };
    });
    const stage =
      escape.pending?.stage ??
      (escape.phase === 'cinematic'
        ? 'night'
        : escape.out.length && escape.caption === 'The survivors are safe.'
          ? 'safe'
          : eyes.step === 'retreat' && (eyes.player?.x ?? 0) > 95 && eyes.enemies.some(e => e.drawn && e.hp > 0)
            ? 'rail'
            : null);
    if (stage && !l6RailCaptures.has(stage)) {
      if (escape.phase === 'cinematic') {
        await press([]);
        await releaseAim();
      }
      l6RailCaptures.add(stage);
      await page.evaluate(() => window.__SS__!.pause());
      try {
        for (const zoom of [1, 1.5]) {
          await page.evaluate(async z => {
            window.__SS__!.camera.zoom(z);
            await window.__SS__!.screenshotReady();
          }, zoom);
          const file = await capture(`L6-${stage}-${quality}-z${zoom}`);
          log({ l6RailCapture: { stage, file, quality: quality, zoom, ...escape } });
        }
      } finally {
        await page.evaluate(z => {
          (window as unknown as { __qaL6Photo: unknown }).__qaL6Photo = null;
          window.__SS__!.camera.zoom(z);
          window.__SS__!.resume();
        }, zoom);
      }
    }
  }
}

/** Captures the L6 opening and retreat fights with their pause audit. */
export async function captureHold(
  eyes: Eyes,
  ctx: {
    page: Page;
    quality: string;
    zoom: number;
    captureZooms?: number[];
    state: { fight: boolean; retreat: boolean };
    capture: (name: string) => Promise<string>;
  },
): Promise<void> {
  const { page, quality, zoom, captureZooms, state, capture } = ctx;
  const openingCapture = !state.fight && eyes.step === 'stop' && eyes.enemies.filter(e => e.drawn && e.d < 15 && e.hp > 0).length >= 3;
  const retreatCapture = !state.retreat && eyes.step === 'retreat' && eyes.enemies.some(e => e.drawn && e.d < 3 && e.hp > 0);
  if (process.env.PLAYTEST_L6_HOLD_CAPTURES === '1' && (openingCapture || retreatCapture)) {
    if (openingCapture) state.fight = true;
    else state.retreat = true;
    await page.evaluate(() => {
      const audit = (window as unknown as { __l6HoldAudit?: Record<string, unknown> }).__l6HoldAudit;
      if (audit) {
        audit.capturePaused = true;
        audit.captureStartedAt = performance.now();
      }
      window.__SS__!.pause();
    });
    try {
      for (const zoom of captureZooms ?? [0.5, 1.5]) {
        await page.evaluate(async z => {
          window.__SS__!.camera.zoom(z);
          await window.__SS__!.screenshotReady();
        }, zoom);
        await capture(`L6-${openingCapture ? 'hold' : 'retreat'}-${quality}-z${zoom}`);
      }
    } finally {
      await page.evaluate(z => {
        window.__SS__!.camera.zoom(z);
        window.__SS__!.resume();
        const audit = (window as unknown as { __l6HoldAudit?: Record<string, unknown> }).__l6HoldAudit;
        if (audit) {
          audit.captureFinishedAt = performance.now();
          audit.capturePaused = false;
        }
      }, zoom);
    }
  }
}

/** Installs the page-side rail observation before the game loads. */
export async function installRailAudit(page: Page): Promise<void> {
  if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1') await page.addInitScript(railAudit);
}

function railAudit(): void {
  const scope = window as unknown as { __qaL6Audit: unknown[]; __qaL6Frames: unknown[]; __qaL6Photo: { stage: string } | null };
  scope.__qaL6Audit = [];
  scope.__qaL6Photo = null;
  scope.__qaL6Frames = [];
  const seen = new Set<string>();
  let nightAt = 0,
    spawnCount = 0,
    deaths = 0,
    frameTick = -1;
  const observe = () => {
    const g = (window.__SCENE__ as unknown as { game?: Game })?.game,
      w = g?.world,
      m = w?.systems.missions?.state,
      s = m?.l6;
    if (w?.scenario === 'L6' && s && !scope.__qaL6Photo) {
      if (m && m.stats.deaths !== deaths) {
        deaths = m.stats.deaths;
        nightAt = 0;
        for (const key of ['safe', 'last-crossed', 'street-clear', 'night', 'night-middle']) seen.delete(key);
      }
      const figures = new Map(window.__SS__!.crowdFigures().map(f => [f.id, f.drawn]));
      const people = s.survivors.map(r => {
        const e = w.entities.get(r.id)!;
        return { id: r.id, status: r.status, hidden: !!e.hidden, drawn: !!figures.get(r.id), hp: e.health.current, ...e.transform };
      });
      const out = people.filter(r => r.status === 'out'),
        live = people.filter(r => !['out', 'dead', 'turned'].includes(r.status));
      const player = w.entities.get(1)!.transform,
        spawns = s.spawnLog.filter(q => q.wave === 3);
      if (spawns.length !== spawnCount) {
        scope.__qaL6Audit.push({ kind: 'cohort', tick: w.tick, player: { ...player }, people, spawns: spawns.slice(spawnCount) });
        spawnCount = spawns.length;
      }
      if (out.length && (w.tick !== frameTick || m?.phase === 'cinematic' || m?.phase === 'result') && scope.__qaL6Frames.length < 20000) {
        scope.__qaL6Frames.push({
          tick: w.tick,
          phase: m?.phase,
          cinematicElapsed: m?.cinematic?.elapsed,
          caption: m?.subtitle?.text,
          player: { ...player },
          out,
          gateAt: s.gateAt,
        });
        frameTick = w.tick;
      }
      if (m?.phase === 'cinematic') nightAt ||= w.tick;
      const cohort = spawns.find(
        row =>
          !seen.has(`cohort-visible-${row.tick}`) &&
          figures.get(row.id) &&
          (w.entities.get(row.id)?.health.current ?? 0) > 0 &&
          Math.hypot(
            (w.entities.get(row.id)?.transform.x ?? Infinity) - player.x,
            (w.entities.get(row.id)?.transform.z ?? Infinity) - player.z,
          ) < 18,
      );
      const stage =
        out.length && !seen.has('safe')
          ? 'safe'
          : out.length && !live.length && !seen.has('last-crossed')
            ? 'last-crossed'
            : out.length && !live.length && out.every(r => r.x >= 266) && !seen.has('street-clear')
              ? 'street-clear'
              : m?.phase === 'cinematic' && !seen.has('night')
                ? 'night'
                : m?.phase === 'cinematic' &&
                    ((m.cinematic?.elapsed ?? 0) >= 180 || (nightAt && w.tick - nightAt >= 180)) &&
                    !seen.has('night-middle')
                  ? 'night-middle'
                  : cohort
                    ? `cohort-visible-${cohort.tick}`
                    : player.x >= 108 && player.x <= 112 && !seen.has('rail-110')
                      ? 'rail-110'
                      : null;
      if (stage && w.entities.get(1)!.health.current > 0) {
        seen.add(stage);
        scope.__qaL6Audit.push({
          kind: stage,
          tick: w.tick,
          phase: m?.phase,
          cinematicElapsed: m?.cinematic?.elapsed,
          caption: m?.subtitle?.text,
          player: { ...player },
          people,
          threats: spawns.map(row => {
            const e = w.entities.get(row.id);
            return {
              ...row,
              at: e && { ...e.transform },
              hp: e?.health.current,
              drawn: !!figures.get(row.id),
              state: e?.infected?.state,
            };
          }),
          gateAt: s.gateAt,
        });
        scope.__qaL6Photo = { stage: `${stage}-attempt-${deaths}` };
        window.__SS__!.pause();
      }
    }
    requestAnimationFrame(observe);
  };
  requestAnimationFrame(observe);
}

/** Exercises one mortal retry using visible threats and physical movement. */
export async function exerciseDeath(
  e: Eyes,
  ctx: {
    page: Page;
    state: { enabled: boolean; mortal: boolean };
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, state, releaseAim, press, wasdToward, hold, log } = ctx;
  if (state.enabled && e.player && (e.step === 'stop' || e.step === 'retreat')) {
    const deaths = await page.evaluate(() => window.__SS__!.missions.state()!.stats.deaths);
    if (deaths === 0) {
      await releaseAim();
      const threat = e.enemies.find(body => body.drawn && body.hp > 0 && !body.corpse);
      await press(threat && threat.d > 1.3 ? wasdToward(e, threat.screen.x, threat.screen.y) : []);
      log({ fixture: 'mortal-death-by-input', tick: e.tick, hp: e.player.hp, target: threat?.id });
      await hold(250);
      return true;
    }
    state.enabled = false;
    log({ fixture: 'mortal-death-by-input-complete', tick: e.tick, deaths });
  }

  return false;
}

/** Walks to and closes the retreat gate through the visible objective. */
export async function closeGate(
  e: Eyes,
  ctx: {
    page: Page;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
    goalScreen: (eyes: Eyes) => Promise<{ x: number; y: number } | null>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
  },
): Promise<boolean> {
  const { page, releaseAim, press, hold, log, goalScreen, wasdToward } = ctx;
  if (e.step === 'retreat' && /Everyone through.*close/i.test(e.objective)) {
    await releaseAim();
    if (e.distance !== null && e.distance < 2) {
      await press([]);
      await page.keyboard.down('KeyE');
      await hold(1400);
      await page.keyboard.up('KeyE');
      log({ l6GateInteraction: e.tick, objective: e.objective });
    } else {
      const goal = await goalScreen(e);
      await press(goal ? wasdToward(e, goal.x, goal.y) : []);
      await hold(150);
    }
    return true;
  }
  return false;
}

/** Covers the survivor column while it retreats through the gate. */
export async function coverRetreat(
  e: Eyes,
  ctx: {
    page: Page;
    state: { crowdUntil: number; aimHeld: number | null };
    nextPhase: () => number;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { page, state, nextPhase, releaseAim, press, hold } = ctx;
  if (e.step === 'retreat' && e.player?.weapons.includes('weapon.army-mg')) {
    state.crowdUntil = 0;
    const targets = e.enemies.filter(b => b.drawn && b.hp > 0 && b.d < 22);
    const threat =
      targets.find(b =>
        e.allies.some(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && Math.hypot(a.x - b.x, a.z - b.z) < 1.6),
      ) ?? targets[0];
    if (threat) {
      // The fixed HUD/minimap objective keeps the column moving while the
      // mouse remains on the highest visible survivor threat.
      const column = e.allies.filter(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && a.following);
      const centre = column.length
        ? {
            x: column.reduce((n, a) => n + a.x, 0) / column.length,
            z: column.reduce((n, a) => n + a.z, 0) / column.length,
            vx: column.reduce((n, a) => n + a.vx, 0) / column.length,
            vz: column.reduce((n, a) => n + a.vz, 0) / column.length,
          }
        : null;
      const follow = centre && { x: centre.x + centre.vx, z: centre.z + centre.vz };
      const points =
        follow && Math.hypot(follow.x - e.player.x, follow.z - e.player.z) > 2
          ? await page.evaluate(
              ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
              { p: e.player, goal: follow },
            )
          : null;
      const destination = /^Rejoin /.test(e.objective) ? e.survivorCueScreen : null;
      const keys = points
        ? markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, nextPhase())
        : destination
          ? markerWalkKeys(destination.x - e.view.w / 2, destination.y - e.view.h / 2, nextPhase())
          : [];
      const closeCrowd = targets.filter(b => b.d < 2.2).length >= 2 && e.player.weapons.includes('weapon.fire-axe');
      if (closeCrowd) {
        await releaseAim();
        state.aimHeld = null;
        await page.mouse.move(threat.aim.x, threat.aim.y);
        await press([...keys, 'KeyJ']);
        await hold(150);
        return true;
      }
      if (e.player.current !== 'weapon.army-mg') {
        await press([]);
        await releaseAim();
        state.aimHeld = null;
        await page.keyboard.press('Digit5');
        await hold(100);
        return true;
      }
      await press(keys);
      await page.mouse.move(threat.aim.x, threat.aim.y);
      if (state.aimHeld === null) await page.mouse.down();
      state.aimHeld = threat.id;
      await hold(150);
      return true;
    }
  }
  return false;
}

/** Selects the carried axe briefly when a close crowd surrounds the courier. */
export function crowdWeapon(e: Eyes, now: number, until: number): { until: number; weapon?: string } {
  if (e.enemies.filter(body => body.d < 1.8).length >= 3) until = now + 650;
  return { until, weapon: now < until && e.player?.weapons.includes('weapon.fire-axe') ? 'weapon.fire-axe' : undefined };
}

/** Records the campaign state at entry and the survivor results on completion. */
export async function levelStart(page: Page, out: string): Promise<void> {
  writeFileSync(join(out, 'campaign-L6.json'), JSON.stringify(await page.evaluate(() => window.__SS__!.campaign.state())));
}
export async function levelFinish(page: Page, log: (entry: object) => void): Promise<void> {
  log({
    l6Result: await page.evaluate(() => {
      const m = window.__SS__!.missions.state()!,
        r = m.result!;
      return { stats: m.stats, rescued: r.rescued, survivorsIn: r.survivorsIn, survivorsLost: r.survivorsLost };
    }),
  });
}

/** Steers toward the visible survivor alarm during the shelter fight. */
export const alarmKeys = (e: Eyes, wasdToward: (eyes: Eyes, x: number, y: number) => string[]): string[] =>
  e.step === 'stop' && e.alarmScreen ? wasdToward(e, e.alarmScreen.x, e.alarmScreen.y) : [];

/** Tracks the injured survivor from the visible pickup cue through the retreat. */
export async function trackEscort(
  e: Eyes,
  ctx: {
    state: { fetchHint: { x: number; z: number } | null; escort: { id: number; x: number; z: number } | null };
    markerRing: () => Promise<{ x: number; y: number; z: number } | null>;
    log: (entry: object) => void;
  },
): Promise<void> {
  const { state, markerRing, log } = ctx;
  if (/help the injured survivor/.test(e.objective)) {
    state.fetchHint = await markerRing();
    state.escort = null;
  } else if (/Bring the injured survivor/.test(e.objective) && !state.escort && state.fetchHint) {
    const hint = state.fetchHint;
    const seen = e.allies
      .filter(b => b.drawn && b.hp > 0 && !b.corpse && b.kind !== 'companion')
      .sort((a, b) => Math.hypot(a.x - hint.x, a.z - hint.z) - Math.hypot(b.x - hint.x, b.z - hint.z))[0];
    if (seen && Math.hypot(seen.x - hint.x, seen.z - hint.z) < 6) {
      state.escort = { id: seen.id, x: seen.x, z: seen.z };
      log({ escortSeen: state.escort, tick: e.tick });
    }
  } else if (e.step !== 'retreat' || /^(Cover the retreat|The group waits: cover the rear)/.test(e.objective)) state.escort = null;
  const seen = state.escort && e.allies.find(b => b.id === state.escort!.id && b.drawn && b.hp > 0 && !b.corpse);
  if (seen && state.escort) {
    state.escort.x = seen.x;
    state.escort.z = seen.z;
  }
}

/** Walks the visible stair bearing when the exit is clear of close threats. */
export async function walkExitStairs(
  e: Eyes,
  ctx: {
    page: Page;
    ring: { x: number; z: number } | null;
    ringDist: number | null;
    groupTarget: { x: number; z: number } | null;
    nextPhase: () => number;
    frame: () => number;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean> {
  const { page, ring, ringDist, groupTarget, nextPhase, frame, releaseAim, press, hold, log } = ctx;
  if (!e.player) return false;
  if (
    e.step === 'exit' &&
    ring &&
    !e.enemies.some(b => b.d < 3) &&
    (!groupTarget || Math.hypot(groupTarget.x - ring.x, groupTarget.z - ring.z) < ringDist!)
  ) {
    // The exit is above two visible stair runs. Clipped ground clicks can
    // lead into their gap; walk the visible bearing from the approach,
    // retaining small lateral corrections instead of rounding to 45°.
    const points = await page.evaluate(
      ({ p, goal }) => {
        const a = window.__SS__!;
        return [a.input.project(p, 'player'), a.input.project(goal, 'player')];
      },
      { p: e.player, goal: ring },
    );
    const keys = markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, nextPhase());
    await releaseAim();
    await press(keys);
    await hold(180);
    if (frame() % 12 === 1) log({ visibleStairWalk: e.tick, keys });
    return true;
  }
  return false;
}

/** Uses the visible rejoin cue and defers group movement while covering retreat threats. */
export const groupCue = (e: Eyes) => (/^Rejoin /.test(e.objective) && e.cue ? e.cue : null);
export const holdGroupMovement = (e: Eyes): boolean =>
  e.step === 'retreat' && !!e.player?.weapons.includes('weapon.army-mg') && e.enemies.some(b => b.drawn && b.hp > 0 && b.d < 16);
export async function moveToGroup(
  e: Eyes,
  ctx: {
    page: Page;
    nextPhase: () => number;
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { page, nextPhase, releaseAim, press, hold } = ctx;
  const goal =
    e.cue && /^Rejoin /.test(e.objective)
      ? await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), e.cue)
      : e.allies.find(a => a.drawn && a.hp > 0 && !a.corpse)?.screen;
  if (!goal) return false;
  await releaseAim();
  await press(markerWalkKeys(goal.x - e.view.w / 2, goal.y - e.view.h / 2, nextPhase()));
  await hold(150);
  return true;
}

/** Records hold-audit performance and verifies the rendered bodies at level entry. */
export async function loadedPerformance(page: Page): Promise<void> {
  if (process.env.PLAYTEST_L6_HOLD_AUDIT === '1')
    await page.evaluate(() => {
      const audit = (window as unknown as { __l6HoldAudit: Record<string, unknown> }).__l6HoldAudit;
      audit.loadedPerf = structuredClone(window.__SS__!.perf());
    });
}
export async function verifyBodies(page: Page): Promise<void> {
  assertRenderedBodies(await page.evaluate(() => window.__SS__!.crowdFigures().map(f => ({ drawn: f.drawn, joints: !!f.joints }))));
}

/** Records a read-only progress snapshot when the visible objective changes. */
export async function progressObservation(page: Page, log: (entry: object) => void): Promise<void> {
  // Diagnostic evidence only: this snapshot never supplies a movement or combat decision.
  log({
    l6Observation: await page.evaluate(() => {
      const a = window.__SS__!,
        m = a.missions.state()!,
        s = m.l6!;
      const p = a.getEntity(1)!;
      return {
        tick: a.tick(),
        deaths: m.stats.deaths,
        player: { transform: p.transform, health: p.health },
        leaderX: s.leaderX,
        tailX: s.tailX,
        paused: s.paused,
        waitFor: s.waitFor,
        gates: s.gates,
        survivors: s.survivors.map(r => ({ ...r, transform: a.getEntity(r.id)?.transform })),
      };
    }),
  });
}

/** Includes visible allies in the shelter observation log. */
export const observationFields = (e: Eyes) => ({
  allies: e.allies.filter(b => b.drawn && b.hp > 0 && !b.corpse).map(b => ({ id: b.id, x: b.x, z: b.z, hp: b.hp, kind: b.kind })),
});

/** Writes the cleanupRail diagnostic artifact during session cleanup. */
export async function cleanupRail(page: Page, out: string, tag: string, log: (entry: object) => void): Promise<void> {
  if (process.env.PLAYTEST_L6_RAIL_CAPTURES === '1' && !page.isClosed()) {
    await page
      .evaluate(() => {
        const s = window as unknown as { __qaL6Audit: unknown[]; __qaL6Frames: unknown[] };
        return { events: s.__qaL6Audit, frames: s.__qaL6Frames };
      })
      .then(data => writeFileSync(join(out, `${tag}-rail-transitions.json`), JSON.stringify(data)))
      .catch(error => log({ l6RailAuditError: String(error) }));
  }
}

/** Writes the cleanupHold diagnostic artifact during session cleanup. */
export async function cleanupHold(page: Page, out: string, tag: string, log: (entry: object) => void): Promise<void> {
  if (process.env.PLAYTEST_L6_HOLD_AUDIT === '1' && !page.isClosed()) {
    await page
      .evaluate('window.__l6HoldAudit')
      .then(data => writeFileSync(join(out, `${tag}-l6-hold.json`), JSON.stringify(data)))
      .catch(error => log({ l6AuditError: String(error) }));
  }
}

/** Supplies the optional hold observer configuration and its fixture profile. */
export function holdAuditConfig() {
  const l6Hold = process.env.PLAYTEST_L6_HOLD_AUDIT === '1';
  return { l6Hold, l6HoldPhases: holdPhases, query: l6Hold ? '&loadProfile=2' : '' };
}

/** Keeps shield, fight and rail capture schedules within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  const l6ShieldPhotos = new Set<number>(),
    l6RailCaptures = new Set<string>();
  const state = { fight: false, retreat: false };
  let gatePhoto = false;
  return {
    async observe(phase, eyes, ctx) {
      if (phase === 'before') gatePhoto = await captureShield(eyes, { ...ctx, l6ShieldPhotos, gatePhoto });
      if (phase === 'after') {
        await captureHold(eyes, { ...ctx, state });
        await captureRail(eyes, { ...ctx, l6RailCaptures });
      }
      return false;
    },
  };
}

/** Holds the optional death exercise state for this playtest session. */
export function createDeathExercise() {
  const state = { enabled: process.env.PLAYTEST_L6_DIE_ONCE === '1', mortal: false };
  return (eyes: Eyes, ctx: Omit<Parameters<typeof exerciseDeath>[1], 'state'>) => exerciseDeath(eyes, { ...ctx, state });
}

/** Keeps the close-crowd weapon window within this session. */
export function createCrowdController() {
  let crowdUntil = 0;
  return {
    async fight(
      eyes: Eyes,
      threat: Body,
      now: number,
      ctx: Omit<Parameters<typeof fightCrowd>[3], 'state'> & { state: { lastCrowdKick: number } },
    ) {
      const state = { crowdUntil, lastCrowdKick: ctx.state.lastCrowdKick };
      const handled = await fightCrowd(eyes, threat, now, { ...ctx, state });
      crowdUntil = state.crowdUntil;
      ctx.state.lastCrowdKick = state.lastCrowdKick;
      return handled;
    },
    async retreat(eyes: Eyes, ctx: Omit<Parameters<typeof coverRetreat>[1], 'state'> & { state: { aimHeld: number | null } }) {
      const state = { crowdUntil, aimHeld: ctx.state.aimHeld };
      const handled = await coverRetreat(eyes, { ...ctx, state });
      crowdUntil = state.crowdUntil;
      ctx.state.aimHeld = state.aimHeld;
      return handled;
    },
    weapon(eyes: Eyes, now: number) {
      const choice = crowdWeapon(eyes, now, crowdUntil);
      crowdUntil = choice.until;
      return choice.weapon;
    },
  };
}

/** Covers close contacts while the unarmed shelter group moves toward its retreat marker. */
export async function fightUnarmed(
  e: Eyes,
  threat: Body,
  now: number,
  ctx: {
    page: Page;
    state: { lastCrowdKick: number };
    escort: { id: number } | null;
    ring: { x: number; z: number } | null;
    goalScreen: (eyes: Eyes) => Promise<{ x: number; y: number } | null>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    releaseAim: () => Promise<void>;
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    log: (entry: object) => void;
  },
): Promise<boolean | undefined> {
  const { page, state, escort, ring, goalScreen, wasdToward, releaseAim, press, hold, log } = ctx;
  const contacts = e.enemies.filter(b => b.d < 3).length;
  if (
    !(
      threat.d <= 1.3 &&
      (e.player?.hp ?? 1) / (e.player?.max ?? 1) >= 0.3 &&
      !!e.player?.weapons.every(id => /fists|kick/.test(id)) &&
      (contacts >= 3 || (contacts > 0 && (e.step === 'retreat' || e.step === 'exit')))
    )
  )
    return undefined;
  const escortId = escort?.id;
  const escortNear = escortId === undefined || e.allies.some(b => b.id === escortId && b.drawn && b.d <= 4);
  const walkingAttack = fistsRetreatAttack(contacts);
  const goal = escortNear && (e.step === 'retreat' || e.step === 'exit') ? await goalScreen(e) : null;
  const approach =
    goal && e.player && ring && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 1.5 ? wasdToward(e, goal.x, goal.y) : [];
  await releaseAim();
  if (approach.length) {
    const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
    await page.mouse.move(feet.x, feet.y);
    await press([...approach, walkingAttack]);
    if (now - state.lastCrowdKick > 750) {
      state.lastCrowdKick = now;
      log({ fistsRetreat: e.tick, keys: approach, attack: walkingAttack, enemy: threat.id });
    }
    return true;
  }
  if (now - state.lastCrowdKick > 750) {
    const feet = await page.evaluate(at => window.__SS__!.input.project(at, 'destination'), { x: threat.x, z: threat.z });
    await page.mouse.move(feet.x, feet.y);
    await press([walkingAttack]);
    await hold(400);
    await press([]);
    state.lastCrowdKick = now;
    log({ fistsAtRing: e.tick, attack: walkingAttack, enemies: contacts });
  }
  await press([]);
  return false;
}

/** Allows unarmed cover when the shelter objective asks the courier to protect visible allies. */
export function canCoverUnarmed(eyes: Eyes, ally: Body, underAttack: boolean): boolean {
  const coverRequested =
    eyes.step === 'shelter' ||
    eyes.step === 'stop' ||
    ((eyes.step === 'retreat' || eyes.step === 'exit') && (/cover the rear|Stay with the group/.test(eyes.objective) || underAttack));
  return coverRequested && ally.drawn && ally.hp > 0 && !ally.corpse;
}

/** Leave a stationary escort ring clear for a nearby follower to pass through. */
class EscortClearance {
  private ring: { x: number; z: number } | null = null;
  private bearing: { x: number; z: number } | null = null;
  private goal: { x: number; z: number } | null = null;
  sample(
    step: string | null,
    player: { x: number; z: number },
    ring: { x: number; z: number } | null,
    allies: { x: number; z: number; hp: number; drawn: boolean; corpse: boolean; kind?: string }[],
    stalledSeconds: number,
  ): { x: number; z: number } | null {
    if (step !== 'retreat' || !ring) {
      this.ring = this.bearing = this.goal = null;
      return null;
    }
    const distance = this.ring ? Math.hypot(ring.x - this.ring.x, ring.z - this.ring.z) : 0;
    if (this.ring && distance > 0.5) {
      this.bearing = { x: (ring.x - this.ring.x) / distance, z: (ring.z - this.ring.z) / distance };
      this.goal = null;
    }
    this.ring = { ...ring };
    if (
      !this.goal &&
      this.bearing &&
      stalledSeconds >= 8 &&
      Math.hypot(player.x - ring.x, player.z - ring.z) < 1.2 &&
      allies.some(a => a.drawn && a.hp > 0 && !a.corpse && a.kind !== 'companion' && Math.hypot(a.x - player.x, a.z - player.z) < 3)
    ) {
      this.goal = { x: ring.x + this.bearing.x * 3.5, z: ring.z + this.bearing.z * 3.5 };
    }
    // Retain the clearance position while this ring waits; returning immediately
    // to the ring would put the courier back in the follower's path.
    return this.goal;
  }
}

/** Creates per-level escort-clearance tracking at level start. */
export const createEscortClearance = () => new EscortClearance();

/** Finds the visible group when it is outside this level's escort range. */
export const groupTarget = (e: Eyes) =>
  e.player && (e.step === 'retreat' || e.step === 'exit') ? visibleGroupCentre(e.player, e.allies, 8) : null;
