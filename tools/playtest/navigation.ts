/** Executes common on-foot navigation, prompt interaction and stuck recovery from level policy decisions. */
import type { Page } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { Eyes } from './eyes';
import type { LevelRun } from './types';
import type { NavigationPolicy } from './navigation-policy';
import type { createLevelSearchControllers } from './level-scripts';
import { dodgeWalkKeys, markerWalkKeys } from './input';
type Point = { x: number; z: number };
export interface MovementState {
  ring: (Point & { y: number }) | null;
  lastE: number;
  lastPos: Point & { wall: number };
  navUntil: number;
  navAssist: boolean;
  navEpisodes: number;
  navLog: number;
  navPos: Point & { wall: number };
  sideStep: number;
  unstickDir: number;
  lastClick: number;
  stairFrame: number;
}
export interface MovementContext {
  page: Page;
  visibleOnly: boolean;
  run: LevelRun;
  lastProgress: { wall: number };
  goalScreen(e: Eyes): Promise<{ x: number; y: number } | null>;
  levelSearch: ReturnType<typeof createLevelSearchControllers>;
  navigationPolicies(level: string | null): NavigationPolicy;
  press(keys: string[]): Promise<void>;
  releaseAim(): Promise<void>;
  safe(x: number, y: number, e: Eyes): { x: number; y: number };
  walkTowardScreenPoint(x: number, y: number): Promise<void>;
  wasdToward(e: Eyes, x: number, y: number): string[];
  assist(what: string, data?: object): void;
  log(entry: object): void;
}
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export async function navigate(
  e: Eyes,
  observation: { atRing: boolean; ringDist: number | null; stuckSim: number; stuckWall: number },
  state: MovementState,
  ctx: MovementContext,
): Promise<void> {
  const { atRing, ringDist, stuckSim, stuckWall } = observation;
  const {
    page,
    visibleOnly,
    run,
    lastProgress,
    goalScreen,
    levelSearch,
    navigationPolicies,
    press,
    releaseAim,
    safe,
    walkTowardScreenPoint,
    wasdToward,
    assist,
    log,
  } = ctx;
  let { ring, lastE, lastPos, navUntil, navAssist, navEpisodes, navLog, navPos, sideStep, unstickDir, lastClick, stairFrame } = state;
  try {
    let g = await goalScreen(e);
    g = (await levelSearch.get(e.level)?.screen(e, page, ring)) ?? g;
    if (stuckSim > 60 && (atRing || !g) && Date.now() - lastE > 4000) {
      lastE = Date.now();
      await press([]);
      await page.keyboard.down('KeyE');
      await hold(1600);
      await page.keyboard.up('KeyE');
      return;
    }
    // Prompts near the objective (or naming it) get E; side prompts (push a dumpster) are ignored like a player would.
    const relevant =
      e.prompt &&
      !/^push\b/i.test(e.prompt) &&
      (atRing ||
        (e.distance !== null && e.distance < 6) ||
        /pick|take|grab|open|bar|unbar|play|pack|install|release|board|enter|recover|console|activate/i.test(e.prompt));
    if (relevant && Date.now() - lastE > 2500) {
      lastE = Date.now();
      log({ prompt: e.prompt, tick: e.tick });
      await press([]);
      await page.keyboard.down('KeyE');
      await hold(1400);
      await page.keyboard.up('KeyE');
      return;
    }
    if (!g && !e.marker?.visible) {
      // No ring/arrow: follow what the minimap shows (L5 "Search <place>" cue pin, or the active step's pin).
      const levelPin = !visibleOnly ? (await navigationPolicies(e.level).locate('cue', e, page)).cue : null;
      const pin = levelPin?.handled
        ? levelPin.pin
        : await page.evaluate(strict => {
            if (strict) {
              const cue = document.querySelector<HTMLElement>('[data-survivor]:not([hidden])');
              const p = window.__SS__!.getEntity(1)?.transform;
              return cue && cue.offsetParent !== null && p
                ? {
                    x: Number(cue.dataset.worldX),
                    y: p.y,
                    z: Number(cue.dataset.worldZ),
                    from: cue.getAttribute('aria-label') ?? 'visible minimap cue',
                  }
                : null;
            }
            const lab = window.__SCENE__ as unknown as { game?: { world: Game['world'] } } | undefined;
            const m = lab?.game?.world.systems.missions,
              p = lab?.game?.world.entities.get(1)?.transform;
            if (!m || !p) return null;
            const step = m.def.steps.find(s => m.state.steps[s.id]?.status === 'active' && s.waypoint !== false);
            const pinEl = step && document.querySelector<HTMLElement>(`[data-testid="mission-pin-${step.id}"]:not([hidden])`);
            if (step && pinEl) {
              const a = m.def.anchors[step.anchor];
              return a ? { x: a.x, y: a.y ?? 0, z: a.z, from: `minimap pin ${step.id}` } : null;
            }
            return null;
          }, visibleOnly);
      if (pin) {
        const changed = !ring || Math.hypot(ring.x - pin.x, ring.z - pin.z) > 0.5;
        ring = { x: pin.x, y: pin.y, z: pin.z };
        // A new pin: re-evaluate distances against it on the next pass.
        if (changed) {
          log({ pinGoal: pin, tick: e.tick });
          await press([]);
          return;
        }
        // Cue pins use the same movement and stalled-route recovery as an
        // objective arrow. Repeated nearby clicks must not bypass that recovery.
        g = await page.evaluate(q => window.__SS__!.input.project(q, 'destination'), ring);
      } else {
        await press([]);
        await hold(200);
        return;
      }
    }
    const arrived = atRing && ringDist! < 1.2;
    // WASD progress is stalled: the player is lost. Locate via the game's nav grid toward the ring and walk it with WASD (logged).
    const moved = e.player ? Math.hypot(e.player.x - lastPos.x, e.player.z - lastPos.z) : 0;
    if (moved > 2.5 && e.player) {
      lastPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
    }
    // Once lost, keep walking the located route for at least 20 s (clicks led back into the same trap otherwise).
    // Far rings: walk the street route (the nav grid stands in for the player's map sense); clicks take over within 25 m.
    const far = !visibleOnly && ringDist !== null && ringDist > 25;
    const stalled = far || (Date.now() - lastPos.wall) / 1000 > 10 || stuckWall > 30 || Date.now() < navUntil;
    const routeGoal = navigationPolicies(e.level).decide(e, visibleOnly).routeGoal;
    if (
      (navigationPolicies(e.level).decide(e, visibleOnly).markerRecovery || routeGoal) &&
      !atRing &&
      ring &&
      e.player &&
      Date.now() - lastPos.wall > 3000
    ) {
      // A raised marker can make repeated ground clicks stop on the stair edge.
      // Project both visible positions onto the courier's current floor and
      // walk toward the marker with physical keys, without reading navigation.
      const points = await page.evaluate(
        ({ p, goal }) => {
          const a = window.__SS__!;
          return [a.input.project(p, 'player'), a.input.project(goal, 'player')];
        },
        { p: e.player, goal: routeGoal ?? ring },
      );
      const dx = points[1].x - points[0].x,
        dy = points[1].y - points[0].y;
      // Follow the minimap route when present; otherwise rotate a blocked bearing.
      const keys = e.route ? wasdToward(e, e.view.w / 2 + dx, e.view.h / 2 + dy) : dodgeWalkKeys(dx, dy, unstickDir++);
      await releaseAim();
      await press(keys);
      await hold(e.route && Math.hypot(e.route.dx, e.route.dz) < 4 ? 250 : 700);
      await press([]);
      log({ visibleMarkerUnstick: e.tick, keys, guidance: e.marker?.guidance, arrow: e.marker && { x: e.marker.x, y: e.marker.y } });
      return;
    }
    // Being within the four-metre observation band is not arrival. The L1
    // fire-bay lip can still need a detour three metres from the trigger;
    // suppressing route recovery there leaves the blocked bearing unrecovered.
    if (!navigationPolicies(e.level).decide(e, visibleOnly).markerRecovery && stalled && !arrived && ring && e.player) {
      if (visibleOnly) {
        const points = await page.evaluate(
          ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
          { p: e.player, goal: ring },
        );
        if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
        const blocked = Date.now() - navPos.wall > 2500;
        const keys = blocked
          ? dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, ++unstickDir)
          : markerWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y, (stairFrame++ % 12) / 12);
        await releaseAim();
        await press(keys);
        await hold(blocked ? 800 : 250);
        if (blocked) {
          navPos.wall = Date.now() - 1000;
          log({ visibleDetour: keys, tick: e.tick });
        }
        return;
      }
      if (!navAssist) {
        navAssist = true;
        if (!far) navEpisodes++;
        navUntil = navEpisodes >= 2 ? Infinity : Date.now() + 20_000;
        if (!far) run.assists++;
        assist(far ? 'nav-follow' : 'nav-locate', { from: { x: e.player.x, z: e.player.z }, ring, distance: e.distance });
      }
      const step = await page.evaluate(
        ({ goal }) => {
          const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world,
            player = w?.entities.get(1);
          if (!w?.systems.infected || !player) return null;
          // Route the physical player capsule, not the wider crowd bake. The
          // crowd grid can return a nearest stop on this side of a frontage even
          // though the player's street route reaches the requested destination.
          const p = player.transform,
            radius = player.combat?.radius ?? 0.3,
            nav = w?.systems.infected.nav.forPlayer(radius);
          const out = { x: 0, z: 0 },
            route = { path: [] as number[], goal: -1, pathIndex: 0 };
          if (!window.__SS__!.steering.route(nav, p, goal, route, radius, out, Infinity, true)) return null;
          const a = window.__SS__!,
            from = a.input.project(p, 'player'),
            d = Math.hypot(out.x - p.x, out.z - p.z) || 1;
          const to = a.input.project({ x: p.x + ((out.x - p.x) / d) * 3, z: p.z + ((out.z - p.z) / d) * 3 }, 'player');
          return { dx: to.x - from.x, dy: to.y - from.y };
        },
        { goal: ring },
      );
      if (Date.now() - navLog > 3000) {
        navLog = Date.now();
        log({
          nav: step,
          keys: step ? wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy) : null,
          at: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) },
          tick: e.tick,
        });
      }
      // The route can run through something solid (a parked car): when the keys do not move us for 3 s, side-step around it.
      if (Math.hypot(e.player.x - navPos.x, e.player.z - navPos.z) > 0.6) navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
      if (step && Date.now() - navPos.wall > 3000) {
        const sides = [['KeyW'], ['KeyD'], ['KeyS'], ['KeyA'], ['KeyW', 'KeyD'], ['KeyS', 'KeyA'], ['KeyW', 'KeyA'], ['KeyS', 'KeyD']];
        sideStep = (sideStep + 1) % sides.length;
        log({ navBlocked: { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) }, try: sides[sideStep], tick: e.tick });
        await press(sides[sideStep]);
        await hold(1200);
        await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
        await hold(800);
        navPos.wall = Date.now() - 1500;
        return;
      }
      if (step) {
        await press(wasdToward(e, e.view.w / 2 + step.dx, e.view.h / 2 + step.dy));
        await hold(350);
        return;
      }
      unstickDir = (unstickDir + 1) % 4;
      await press([['KeyA'], ['KeyD'], ['KeyW'], ['KeyS']][unstickDir]);
      await hold(700);
      await press([]);
      return;
    }
    // Close to the ring but not in it (a click on the ring can pick a body lying there): step in with WASD like a player would.
    if (
      atRing &&
      ring &&
      e.player &&
      Math.hypot(ring.x - e.player.x, ring.z - e.player.z) > 0.35 &&
      (Date.now() - lastProgress.wall) / 1000 > 4
    ) {
      const r = await page.evaluate(
        ({ ring, p }) => {
          const a = window.__SS__!;
          return [a.input.project(ring, 'player'), a.input.project(p, 'player')];
        },
        { ring, p: { x: e.player.x, z: e.player.z } },
      );
      await press(wasdToward(e, e.view.w / 2 + r[0].x - r[1].x, e.view.h / 2 + r[0].y - r[1].y));
      await hold(200);
      await press([]);
      if (Date.now() - navLog > 3000) {
        navLog = Date.now();
        log({ ringStep: { x: +e.player.x.toFixed(2), z: +e.player.z.toFixed(2) }, ring, tick: e.tick });
      }
      return;
    }
    if (navAssist && !stalled) {
      navAssist = false;
      await press([]);
      log({ navAssistEnd: e.tick });
    }
    if (!g) {
      await hold(150);
      return;
    }
    if (!arrived && Date.now() - lastClick > 900) {
      await press([]);
      const s = safe(g.x, g.y, e);
      await walkTowardScreenPoint(s.x, s.y);
      lastClick = Date.now();
    } else if (arrived) await press([]);
    await hold(150);
  } finally {
    Object.assign(state, {
      ring,
      lastE,
      lastPos,
      navUntil,
      navAssist,
      navEpisodes,
      navLog,
      navPos,
      sideStep,
      unstickDir,
      lastClick,
      stairFrame,
    });
  }
}
