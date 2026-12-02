/** Owns the L5 decisions and observations used by real-input playtest sessions. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { visibleGroupCentre } from '../../../../playtest/eyes';
import { l5Of } from '../../../../../src/levels/L5/access';
import type { Game } from '../../../../../src/game/Game';
import type { Page } from 'playwright';
import { l5Fires, l5Survivors } from '../../../../../src/levels/L5/data';
import type { Eyes } from '../../../../playtest/eyes';

/** Street search destinations used by the L5 real-input playtest. */
// Explore the public street grid until a sign-of-life ping supplies a discovery
// destination. These are street intersections, independent of hiding places.
export const l5SearchStreets = [-40, 0, 46].flatMap(z =>
  [-60, -30, 0, 30, 60].map(x => ({ key: `explore:${x}:${z}`, ringAt: [x, z], place: 'street exploration' })),
);

/** Hold position to attack a visible infected in close contact. */
export const holdAgainstContact = (eyes: Eyes): boolean =>
  eyes.enemies.some(body => body.drawn && body.hp > 0 && !body.corpse && body.d < 3);

/** Restricts the quiet search to nearby threats unless the loud diagnostic is enabled. */
export const combatReach = (): number | undefined => (process.env.PLAYTEST_L5_LOUD !== '1' ? 3 : undefined);

/** Selects the next search destination from cues, HUD samples, and the optional authored tour. */
export function searchDestination(
  e: Eyes,
  player: NonNullable<Eyes['player']>,
  searched: Set<string>,
  planned: boolean,
  order: string[] | undefined,
  hudGuess: { x: number; z: number; key: string } | null,
) {
  const cueKey = e.cue && `heard:${e.cue.x}:${e.cue.z}`;
  return planned && order
    ? l5Survivors.filter(s => !searched.has(s.key)).sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))[0]
    : e.cue && cueKey && !searched.has(cueKey)
      ? { key: cueKey, ringAt: [e.cue.x, e.cue.z], place: e.cue.text }
      : hudGuess
        ? { key: hudGuess.key, ringAt: [hudGuess.x, hudGuess.z], place: 'HUD distance trilateration' }
        : planned
          ? l5Survivors
              .filter(s => !searched.has(s.key))
              .sort(
                (a, b) =>
                  Math.hypot(a.ringAt[0] - player.x, a.ringAt[1] - player.z) - Math.hypot(b.ringAt[0] - player.x, b.ringAt[1] - player.z),
              )[0]
          : l5SearchStreets
              .filter(s => !searched.has(s.key))
              .sort(
                (a, b) =>
                  Math.hypot(a.ringAt[0] - player.x, a.ringAt[1] - player.z) - Math.hypot(b.ringAt[0] - player.x, b.ringAt[1] - player.z),
              )[0];
}

/** Routes around visible street fires while approaching a search destination. */
export function fireDetour(
  player: NonNullable<Eyes['player']>,
  ring: { x: number; y: number; z: number },
  tick: number,
  log: (entry: object) => void,
) {
  // D2: the burning street fires (hazard.fire, 30-35 per tick window) killed the courier 30 times on the plaza route; a player sees the
  // flames and steps round them: aim at a point beside a fire that sits on the straight line to the destination.
  for (const f of l5Fires) {
    const vx = ring.x - player.x,
      vz = ring.z - player.z,
      len = Math.hypot(vx, vz) || 1,
      t = Math.max(0, Math.min(1, ((f.at[0] - player.x) * vx + (f.at[1] - player.z) * vz) / (len * len)));
    const off = Math.hypot(player.x + vx * t - f.at[0], player.z + vz * t - f.at[1]);
    if (
      !f.deep &&
      off < f.r + 2.4 &&
      Math.hypot(f.at[0] - player.x, f.at[1] - player.z) < 12 &&
      Math.hypot(f.at[0] - ring.x, f.at[1] - ring.z) > f.r + 3
    ) {
      const nx = -vz / len,
        nz = vx / len,
        side = (f.at[0] - player.x) * nx + (f.at[1] - player.z) * nz > 0 ? -1 : 1;
      const via = { x: f.at[0] + nx * side * (f.r + 3.4), z: f.at[1] + nz * side * (f.r + 3.4), y: 0 };
      if (tick % 120 < 4) log({ l5FireDetour: f.at, via, tick });
      return via;
    }
  }
  return ring;
}

/** Validates the optional survivor tour and returns its search configuration. */
export function searchConfig(visibleOnly: boolean) {
  const order = process.env.PLAYTEST_L5_ORDER?.split(',');
  if (order && (new Set(order).size !== 5 || order.some(key => !l5Survivors.some(s => s.key === key))))
    throw new Error('PLAYTEST_L5_ORDER requires all five survivor keys once');
  return { order, planned: (process.env.PLAYTEST_L5_TOUR === '1' || !!order) && !visibleOnly };
}

/** Captures the L5 metro rescue with a temporary wide camera. */
export async function captureMetro(
  eyes: Eyes,
  ctx: {
    page: Page;
    zoom: number;
    captured: boolean;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    capture: (name: string) => Promise<string>;
  },
): Promise<boolean> {
  const { page, zoom, captured, press, releaseAim, capture } = ctx;
  if (process.env.PLAYTEST_L5_TRUCK_PHOTO === '1' && !captured && eyes.step === 'metro' && eyes.phase === 'playing' && !eyes.loading) {
    await press([]);
    await releaseAim();
    try {
      // Photo framing only, at the physically reached final rescue; clock stays live.
      await page.evaluate(async () => {
        window.__SS__!.camera.zoom(0.5);
        await window.__SS__!.screenshotReady();
      });
      await capture('L5-metro-unpaused-z0.5');
    } finally {
      await page.evaluate(z => window.__SS__!.camera.zoom(z), zoom);
    }
    return true;
  }
  return false;
}

/** Guards the first found survivor for the configured physical-input diagnostic. */
export async function guardFirst(
  e: Eyes,
  ctx: {
    page: Page;
    state: { done: boolean; started: boolean };
    log: (entry: object) => void;
    capture: (name: string) => Promise<string>;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    fight: (eyes: Eyes) => Promise<boolean>;
  },
): Promise<boolean> {
  const { page, state, log, capture, press, releaseAim, hold, wasdToward, fight } = ctx;
  if (process.env.PLAYTEST_L5_GUARD_FIRST === '1' && !state.done && e.player) {
    const guard = await page.evaluate(() => {
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
      const row = w.systems.missions?.state.l5?.survivors.filter(r => r.foundAt > 0).sort((a, b) => a.foundAt - b.foundAt)[0];
      const actor = row && w.entities.get(row.id);
      return row && actor
        ? {
            tick: w.tick,
            foundAt: row.foundAt,
            id: row.id,
            status: row.status,
            hp: actor.health.current,
            at: { ...actor.transform },
            playerHp: w.entities.get(1)!.health.current,
            deaths: w.systems.missions!.state.stats.deaths,
            god: w.systems.combat!.damage.god,
          }
        : null;
    });
    if (guard) {
      if (!state.started) {
        state.started = true;
        log({
          l5GuardStart: guard,
          policy: 'Stay within five metres for 30 sim seconds and use ordinary mouse fire; physical input only',
        });
        await capture('l5-guard-start');
      }
      if (guard.tick >= guard.foundAt + 1800 || guard.hp <= 0 || guard.status !== 'following') {
        state.done = true;
        log({ l5GuardResult: guard, protectedSeconds: (guard.tick - guard.foundAt) / 60 });
        await capture('l5-guard-result');
      } else {
        if (Math.hypot(guard.at.x - e.player.x, guard.at.z - e.player.z) > 5) {
          const point = await page.evaluate(at => window.__SS__!.input.project(at, 'player'), guard.at);
          await press(wasdToward(e, point.x, point.y));
        } else {
          const engaged = await fight(e);
          await press([]);
          if (!engaged) await releaseAim();
        }
        await hold(120);
        return true;
      }
    }
  }
  return false;
}

/** Records the metro ingress and shutter timing diagnostic. */
export async function auditMetro(ctx: {
  page: Page;
  metroShots: Set<string>;
  capture: (name: string) => Promise<string>;
  log: (entry: object) => void;
}): Promise<void> {
  const { page, metroShots, capture, log } = ctx;
  if (process.env.PLAYTEST_METRO_AUDIT === '1') {
    const metro = await page.evaluate(() => {
      const g = (window.__SCENE__ as unknown as { game: Game }).game,
        w = g.world,
        s = w.systems.missions!.state.l5!;
      const audit = window as unknown as { __metroTicks?: unknown[] };
      if (!audit.__metroTicks) {
        audit.__metroTicks = [];
        const mission = w.systems.missions!;
        w.events.on(
          'sim.tick',
          () => {
            if (w.systems.missions !== mission || !s.metroAt) return;
            const door = mission.def.anchors['l5-metro-shutter'];
            audit.__metroTicks!.push({
              tick: w.tick,
              metroAt: s.metroAt,
              shutterAt: s.shutterAt,
              doneAt: s.doneAt,
              phase: s.phase,
              gateOpen: mission.state.gates['l5-metro-shutter'],
              player: { ...w.entities.get(1)!.transform },
              companion: [...w.entities.iterate()]
                .filter(e => e.companion)
                .map(e => ({
                  transform: { ...e.transform },
                  hidden: e.hidden,
                  state: structuredClone(e.companion),
                  locomotion: structuredClone(e.locomotion),
                })),
              survivors: s.survivors.map(r => {
                const e = w.entities.get(r.id);
                return {
                  key: r.key,
                  status: r.status,
                  transform: e && { ...e.transform },
                  inside: !!e && l5Of(mission)!.insideStation(e.transform) && e.transform.z < door.z - 1,
                };
              }),
            });
          },
          100,
        );
      }
      return {
        tick: w.tick,
        phase: s.phase,
        metroAt: s.metroAt,
        shutterAt: s.shutterAt,
        text: l5Of(w.systems.missions!)!.metroStatus(),
        input: { effective: w.inputFrame, device: w.deviceInput },
        player: { ...w.entities.get(1)!.transform },
        companion: [...w.entities.iterate()]
          .filter(actor => actor.companion)
          .map(actor => ({ transform: { ...actor.transform }, companion: actor.companion })),
        survivors: s.survivors.map(r => {
          const actor = w.entities.get(r.id)!;
          return {
            key: r.key,
            status: r.status,
            transform: { ...actor.transform },
            ingress: l5Of(w.systems.missions!)!.ingress(actor),
            civilian: actor.civilian,
            locomotion: actor.locomotion,
          };
        }),
      };
    });
    log({ metro });
    const shot = metro.shutterAt ? 'closed' : metro.metroAt ? (metro.tick - metro.metroAt >= 600 ? 'waiting-10s' : 'arrival') : null;
    if (shot && !metroShots.has(shot)) {
      metroShots.add(shot);
      await capture(`metro-${shot}`);
    }
  }
}

/** Adds the optional authored search order to the level-start log. */
export const startFields = (order: string[] | undefined): object => (order ? { authoredMapTourOrder: order } : {});

/** Keeps moving during the search and metro approach while covering threats. */
export const coverDistance = (e: Eyes): number | undefined => (e.step === 'look' || e.step === 'metro' ? 2 : undefined);

/** Uses the visible survivor group as the covering goal when it falls behind. */
export const groupTarget = (e: Eyes): { x: number; z: number } | null =>
  e.step === 'look' && e.player ? visibleGroupCentre(e.player, e.allies, 5, true) : null;
export const coverTarget = groupTarget;

/** Executes the HUD-guided survivor search and physical interaction. */
export async function search(
  e: Eyes,
  ctx: {
    page: Page;
    searchedL5Places: Set<string>;
    plannedL5Search: boolean;
    l5Order: string[] | undefined;
    state: {
      l5SearchStop: { key: string; x: number; z: number } | null;
      hudSamples: { x: number; z: number; d: number }[];
      l5SearchFound: number;
      l5SearchArrived: number;
      ring: { x: number; y: number; z: number } | null;
    };
    run: { assists: number };
    log: (entry: object) => void;
    assist: (what: string, data?: object) => void;
    press: (keys: string[]) => Promise<void>;
    releaseAim: () => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { page, searchedL5Places, plannedL5Search, l5Order, state, run, log, assist, press, releaseAim, hold } = ctx;
  if (e.step === 'look' && e.player) {
    if (state.l5SearchStop?.key.startsWith('explore:') && e.cue && !searchedL5Places.has(`heard:${e.cue.x}:${e.cue.z}`))
      state.l5SearchStop = null;
    const hudGuess = sampleHud(e, e.player, state, searchedL5Places);
    if (hudGuess && state.l5SearchStop?.key.startsWith('explore:')) state.l5SearchStop = null;
    if (
      hudGuess &&
      state.l5SearchStop?.key.startsWith('hud:') &&
      state.l5SearchStop.key !== hudGuess.key &&
      Math.hypot(hudGuess.x - state.l5SearchStop.x, hudGuess.z - state.l5SearchStop.z) > 6
    )
      state.l5SearchStop = null;
    if (!state.l5SearchStop) {
      // Keep a heard, visible minimap cue after its short sound ping fades.
      // Otherwise every new decision loses the destination mid-approach.
      const next = searchDestination(e, e.player, searchedL5Places, plannedL5Search, l5Order, hudGuess);

      if (next) {
        state.l5SearchStop = { key: next.key, x: next.ringAt[0], z: next.ringAt[1] };
        if (next.key.startsWith('explore:') || next.key.startsWith('hud:')) {
          // Public map intersections can be covered by a wreck. Exploration
          // stops at the reachable street beside it; a heard survivor cue
          // keeps its exact authored discovery destination.
          const requested = { x: state.l5SearchStop.x, z: state.l5SearchStop.z };
          const reachable = await page.evaluate(
            ({ player, goal }) => {
              const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
                radius = w.entities.get(1)!.combat!.radius;
              const nav = w.systems.infected!.nav.forPlayer(radius).withClearance(radius),
                path: number[] = [];
              const from = nav.nearestCell(player.x, player.z, radius);
              if (!nav.reachPath(from, goal, path, Infinity)) return null;
              const cell = path.at(-1) ?? from;
              return cell >= 0 ? { x: nav.x(cell), z: nav.z(cell) } : null;
            },
            { player: e.player, goal: requested },
          );
          if (!reachable) {
            searchedL5Places.add(next.key);
            state.l5SearchStop = null;
            log({ unreachableStreetExploration: requested, tick: e.tick });
            return true;
          }
          if (Math.hypot(reachable.x - requested.x, reachable.z - requested.z) > 0.5) {
            run.assists++;
            assist('reachable public street exploration', {
              requested,
              reachable,
              input: 'physical WASD/mouse; read-only cloned street navigation',
            });
          }
          Object.assign(state.l5SearchStop, reachable);
        }
        state.l5SearchFound = Number(/Survivors found (\d+)\/5/.exec(e.tracker)?.[1] ?? 0);
        if (next.key.startsWith('heard:')) log({ heardL5Cue: { text: next.place, destination: state.l5SearchStop }, tick: e.tick });
        else if (next.key.startsWith('hud:'))
          log({ l5HudSearch: state.l5SearchStop, samples: state.hudSamples.length, d: e.distance, tick: e.tick });
        else if (next.key.startsWith('explore:')) log({ l5StreetExploration: state.l5SearchStop, tick: e.tick });
        else {
          run.assists++;
          assist('planned L5 map search', {
            place: next.place,
            destination: state.l5SearchStop,
            input: 'physical WASD + mouse/E; static authored map, no hidden survivor-state reads or world writes',
          });
        }
      }
    }
    if (state.l5SearchStop) {
      state.ring = { ...state.l5SearchStop, y: 0 };
      state.ring = fireDetour(e.player, state.ring, e.tick, log) ?? state.ring;
      if (await finishSearchStop(e, e.player, state, searchedL5Places, { press, releaseAim, hold })) return true;
    }
  }
  return false;
}

function sampleHud(
  e: Eyes,
  player: NonNullable<Eyes['player']>,
  state: { hudSamples: { x: number; z: number; d: number }[] },
  searchedL5Places: Set<string>,
) {
  // Trilaterate the hiding place from the HUD distance read along the walk (visible numbers + own position only).
  const lastSample = state.hudSamples.at(-1);
  if (e.distance !== null && e.distance !== undefined) {
    if (lastSample && Math.hypot(player.x - lastSample.x, player.z - lastSample.z) > 25) state.hudSamples = [];
    const prev = state.hudSamples.at(-1);
    if (prev && Math.abs(e.distance - prev.d) > Math.hypot(player.x - prev.x, player.z - prev.z) + 3) state.hudSamples = []; // the nearest target changed
    if (!state.hudSamples.length || Math.hypot(player.x - state.hudSamples.at(-1)!.x, player.z - state.hudSamples.at(-1)!.z) >= 3)
      state.hudSamples.push({ x: player.x, z: player.z, d: e.distance });
    if (state.hudSamples.length > 10) state.hudSamples.shift();
  }
  let hudGuess: { x: number; z: number; key: string } | null = null;
  if (state.hudSamples.length >= 3 && (e.distance ?? 99) <= 30) {
    let best: { x: number; z: number; err: number } | null = null;
    for (let gx = player.x - 32; gx <= player.x + 32; gx += 1)
      for (let gz = player.z - 32; gz <= player.z + 32; gz += 1) {
        let err = 0;
        for (const q of state.hudSamples) err += (Math.hypot(gx - q.x, gz - q.z) - q.d) ** 2;
        err /= state.hudSamples.length;
        if (
          !best ||
          err < best.err - 1e-6 ||
          (Math.abs(err - best.err) <= 1e-6 && Math.hypot(gx - player.x, gz - player.z) < Math.hypot(best.x - player.x, best.z - player.z))
        )
          best = { x: gx, z: gz, err };
      }
    const key = best && `hud:${Math.round(best.x / 3)}:${Math.round(best.z / 3)}`;
    if (best && best.err < 4 && !searchedL5Places.has(key!)) hudGuess = { x: best.x, z: best.z, key: key! };
  }
  return hudGuess;
}

async function finishSearchStop(
  e: Eyes,
  player: NonNullable<Eyes['player']>,
  state: { l5SearchStop: { key: string; x: number; z: number } | null; l5SearchFound: number; l5SearchArrived: number },
  searchedL5Places: Set<string>,
  ctx: { press: (keys: string[]) => Promise<void>; releaseAim: () => Promise<void>; hold: (ms: number) => Promise<unknown> },
): Promise<boolean> {
  const { press, releaseAim, hold } = ctx;
  if (!state.l5SearchStop) return false;
  if (Number(/Survivors found (\d+)\/5/.exec(e.tracker)?.[1] ?? 0) > state.l5SearchFound) {
    searchedL5Places.add(state.l5SearchStop.key);
    state.l5SearchStop = null;
    state.l5SearchArrived = 0;
    await press([]);
    return true;
  }
  if (Math.hypot(player.x - state.l5SearchStop.x, player.z - state.l5SearchStop.z) < 2) {
    if (state.l5SearchStop.key.startsWith('explore:')) {
      searchedL5Places.add(state.l5SearchStop.key);
      state.l5SearchStop = null;
      await press([]);
      return true;
    }
    if (!state.l5SearchArrived) {
      state.l5SearchArrived = Date.now();
      await releaseAim();
      await press(['KeyE']);
      await hold(250);
      await press([]);
    }
    // The native reveal accepts standing by the door for one second.
    // Revisited places after checkpoint resume may already be empty.
    if (Date.now() - state.l5SearchArrived >= 1800) {
      searchedL5Places.add(state.l5SearchStop.key);
      state.l5SearchStop = null;
      state.l5SearchArrived = 0;
      await press([]);
      return true;
    }
  } else state.l5SearchArrived = 0;
  return false;
}

/** Projects the active search destination onto the visible play field. */
export async function searchScreen(
  e: Eyes,
  page: Page,
  stop: { x: number; z: number } | null,
  ring: { x: number; y: number; z: number } | null,
) {
  return e.step === 'look' && stop && ring ? page.evaluate(p => window.__SS__!.input.project(p, 'destination'), ring) : null;
}

/** Approaches the visible shotgun during the emergence objective. */
export async function approachShotgun(
  e: Eyes,
  ctx: {
    log: (entry: object) => void;
    walkTowardScreenPoint: (x: number, y: number) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { log, walkTowardScreenPoint, hold } = ctx;
  if (e.step === 'emerge' && !e.player?.weapons.includes('weapon.shotgun')) {
    const shotgun = e.weaponPickups?.find(pickup => pickup.action === 'weapon.shotgun');
    if (shotgun) {
      log({ approachVisibleWeapon: shotgun.action, tick: e.tick });
      await walkTowardScreenPoint(shotgun.screen.x, shotgun.screen.y);
      await hold(200);
      return true;
    }
  }
  return false;
}

/** Writes the optional metro timing receipt. */
export async function writeMetro(page: Page, out: string, tag: string): Promise<void> {
  if (process.env.PLAYTEST_METRO_AUDIT === '1')
    writeFileSync(join(out, `metro-ticks-${tag}.json`), JSON.stringify(await page.evaluate('window.__metroTicks ?? []')));
}

/** Reads the visible survivor cue's authored minimap anchor for non-strict playtests. */
export async function visibleCuePin(
  page: Page,
): Promise<{ handled: boolean; pin: { x: number; y: number; z: number; from: string } | null }> {
  return page.evaluate(() => {
    const game = (window.__SCENE__ as unknown as { game?: Game }).game;
    const mission = game?.world.systems.missions;
    if (!mission?.state.l5 || !game?.world.entities.get(1)) return { handled: false, pin: null };
    const cue = document.querySelector<HTMLElement>('[data-survivor]:not([hidden])');
    if (!cue) return { handled: false, pin: null };
    const anchor = mission.def.anchors[`l5-ring-${cue.dataset.survivor}`];
    return {
      handled: true,
      pin: anchor ? { x: anchor.x, y: anchor.y ?? 0, z: anchor.z, from: `minimap cue ${cue.getAttribute('aria-label')}` } : null,
    };
  });
}

/** Keeps the metro capture schedule within this session. */
export function createCaptures(): import('../../../../playtest/capture-context').LevelCaptures {
  let captured = false;
  return {
    async observe(phase, eyes, ctx) {
      if (phase !== 'middle') return false;
      const taken = await captureMetro(eyes, { ...ctx, captured });
      if (taken) captured = true;
      return taken;
    },
  };
}

/** Keeps the optional first-survivor guard exercise state for this session. */
export function createGuardExercise() {
  const state = { done: false, started: false };
  return (eyes: Eyes, ctx: Omit<Parameters<typeof guardFirst>[1], 'state'>) => guardFirst(eyes, { ...ctx, state });
}

/** Owns the search tour and HUD samples for one browser session. */
export function createSearchController(visibleOnly: boolean) {
  const { order, planned } = searchConfig(visibleOnly);
  const searchedL5Places = new Set<string>();
  const state: Parameters<typeof search>[1]['state'] = {
    l5SearchStop: null,
    hudSamples: [],
    l5SearchFound: 0,
    l5SearchArrived: 0,
    ring: null,
  };
  return {
    reset() {
      searchedL5Places.clear();
      state.l5SearchStop = null;
      state.hudSamples = [];
      state.l5SearchFound = 0;
      state.l5SearchArrived = 0;
      state.ring = null;
    },
    startFields: () => startFields(order),
    async run(
      eyes: Eyes,
      ctx: Omit<Parameters<typeof search>[1], 'searchedL5Places' | 'plannedL5Search' | 'l5Order' | 'state'>,
      ring: typeof state.ring,
    ) {
      state.ring = ring;
      const handled = await search(eyes, { ...ctx, searchedL5Places, plannedL5Search: planned, l5Order: order, state });
      return { handled, ring: state.ring };
    },
    screen: (eyes: Eyes, page: Page, ring: typeof state.ring) => searchScreen(eyes, page, state.l5SearchStop, ring),
  };
}

/** Selects a quiet weapon unless the loud rescue route is explicitly requested. */
export function combatWeapon(weapons: readonly string[], emptyWeapons: readonly string[] = [], nearestEnemy = Infinity): string | null {
  if (process.env.PLAYTEST_L5_LOUD !== '1') return weapons.includes('weapon.fire-axe') ? 'weapon.fire-axe' : null;
  return (
    ['weapon.shotgun', 'weapon.army-mg', 'weapon.handgun', 'weapon.fire-axe']
      .filter(id => id !== 'weapon.shotgun' || nearestEnemy < 6)
      .find(id => weapons.includes(id) && !emptyWeapons.includes(id)) ?? null
  );
}
