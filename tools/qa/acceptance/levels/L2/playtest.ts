/** Owns the L2 decisions and observations used by real-input playtest sessions. */
import type { Page } from 'playwright';
import type { Game } from '../../../../../src/Game';
import { l2Routes } from '../../../../../src/debug/bot/LevelTwoBot';
import type { Eyes } from '../../../../playtest/eyes';

/** Walks the L2 bridge approach using the authored street route and physical input. */
export async function walkBridge(
  e: Eyes,
  ctx: {
    page: Page;
    visibleOnly: boolean;
    marketCrowd: boolean;
    run: { assists: number };
    state: {
      waypoint: number;
      walkLogged: boolean;
      lastPosition: { x: number; z: number } | null;
      navPos: { x: number; z: number; wall: number };
      sideStep: number;
      navLog: number;
    };
    assist: (what: string, data?: object) => void;
    log: (entry: object) => void;
    releaseAim: () => Promise<void>;
    wasdToward: (eyes: Eyes, x: number, y: number) => string[];
    press: (keys: string[]) => Promise<void>;
    hold: (ms: number) => Promise<unknown>;
  },
): Promise<boolean> {
  const { page, visibleOnly, marketCrowd, run, state, assist, log, releaseAim, wasdToward, press, hold } = ctx;
  if (!visibleOnly && e.step === 'bridge' && e.player) {
    // Use the known Main Row → Juniper → Elm street walk. Repeated clicks toward a distant
    // bridge pin cut into fenced backyards; this is map-based steering through real keys,
    // with combat, all objectives and the final gate interaction still live.
    const route = l2Routes.direct;
    if (!state.walkLogged) {
      state.walkLogged = true;
      run.assists++;
      assist('nav-route', { route: 'Main Row → Juniper → Elm → bridge', input: 'physical WASD; no objective or world writes' });
    }
    if (state.lastPosition && Math.hypot(e.player.x - state.lastPosition.x, e.player.z - state.lastPosition.z) > 8) {
      state.waypoint = route.reduce(
        (best, p, i) =>
          Math.hypot(e.player!.x - p.x, e.player!.z - p.z) < Math.hypot(e.player!.x - route[best].x, e.player!.z - route[best].z)
            ? i
            : best,
        0,
      );
    }
    state.lastPosition = { x: e.player.x, z: e.player.z };
    while (
      state.waypoint < route.length - 1 &&
      Math.hypot(e.player.x - route[state.waypoint].x, e.player.z - route[state.waypoint].z) < 2.5
    )
      state.waypoint++;
    const goal = route[state.waypoint];
    const points = await page.evaluate(
      ({ p, goal }) => {
        const a = window.__SS__!,
          w = (window.__SCENE__ as unknown as { game: Game }).game.world;
        const out = { x: goal.x, z: goal.z };
        // The same player navigation used by routed movement locates the street around parked cars.
        if (w.systems.infected)
          window.__SS__!.steering.route(w.systems.infected.nav, p, goal, { path: [], goal: -1, pathIndex: 0 }, 0.45, out, Infinity, true);
        // A distant point behind the close camera reverses its projection.
        // Preserve the route bearing using a nearby point, as nav-follow does.
        const scale = Math.min(1, 4 / (Math.hypot(out.x - p.x, out.z - p.z) || 1));
        out.x = p.x + (out.x - p.x) * scale;
        out.z = p.z + (out.z - p.z) * scale;
        return [a.input.project(p, 'player'), a.input.project(out, 'player')];
      },
      { p: e.player, goal },
    );
    await releaseAim();
    const keys = wasdToward(e, e.view.w / 2 + points[1].x - points[0].x, e.view.h / 2 + points[1].y - points[0].y);
    if (marketCrowd && e.player.weapons.includes('weapon.fire-axe')) {
      const enemy = e.enemies.find(b => b.d < 3);
      if (enemy) {
        await page.mouse.move(enemy.screen.x, enemy.screen.y);
        keys.push('KeyJ');
      }
    }
    if (Math.hypot(e.player.x - state.navPos.x, e.player.z - state.navPos.z) > 0.6)
      state.navPos = { x: e.player.x, z: e.player.z, wall: Date.now() };
    if (Date.now() - state.navPos.wall > 3000) {
      const sides = [['KeyW'], ['KeyD'], ['KeyS'], ['KeyA']];
      state.sideStep = (state.sideStep + 1) % sides.length;
      await press(sides[state.sideStep]);
      await hold(500);
      state.navPos.wall = Date.now();
      log({ marketStreetBlocked: state.waypoint, tick: e.tick });
    }
    await press(keys);
    await hold(180);
    if (Date.now() - state.navLog > 3000) {
      state.navLog = Date.now();
      log({ marketStreetWalk: state.waypoint, goal, tick: e.tick });
    }
    return true;
  }

  return false;
}

/** Keeps the authored bridge walk in charge before engaging nearby threats. */
export const routeBeforeCombat = (e: Eyes): boolean => e.step === 'bridge';
