/** Executes riding with real keys: drivable cars (level vehicle-route policy), the courier bicycle and the motorbike (g-driver-bike). */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { NavigationPolicy } from './navigation-policy';
import { ordinaryNavigationPolicy } from './navigation-policy';
import { createVehicleDriver } from './vehicle-input';
import { MountRider, type MountStep } from './mount-policy';
type Point = { x: number; z: number };
export interface MountServices {
  page: Page;
  keysDown: Set<string>;
  navigationPolicies(level: string | null): NavigationPolicy;
  press(keys: string[]): Promise<void>;
  hold(ms: number): Promise<unknown>;
  wasdToward(e: Eyes, x: number, y: number): string[];
  log(entry: object): void;
  assist(what: string, data?: object): void;
  /** The car driver (level drive policies, e.g. the L9 APC). */
  drive(e: Eyes, goal: Point): Promise<void>;
}
/** A visible prompt that belongs to the objective (not the bike's own get-on/off or a side push). */
export const objectivePrompt = (prompt: string, ringDist: number | null): boolean =>
  !!prompt && !/^push\b|get (?:on|off)|\bride\b|\bmount\b/i.test(prompt) && ringDist !== null && ringDist < 12;

/** Next point of the player's street route toward the ring (the same nav-grid stand-in for map sense as on-foot `nav-follow`). */
async function routePoint(page: Page, goal: Point): Promise<Point | null> {
  return page.evaluate(goal => {
    const w = window.__SCENE__?.game?.world,
      player = w?.entities.get(1);
    if (!w?.systems.infected || !player) return null;
    const p = player.transform,
      radius = player.combat?.radius ?? 0.3,
      nav = w.systems.infected.nav.forPlayer(radius),
      out = { x: 0, z: 0 },
      route = { path: [] as number[], goal: -1, pathIndex: 0 };
    return window.__SS__!.steering.route(nav, p, goal, route, radius, out, Infinity, true) ? { x: out.x, z: out.z } : null;
  }, goal);
}

export function createMountDriver(s: MountServices) {
  // The bike gets its own steering memory (which of A/D turns which way, recovery) and no level car policy.
  const bike = createVehicleDriver(() => ordinaryNavigationPolicy, s.keysDown, s.press, s.log, true);
  const rider = new MountRider();
  let routeLogged: Point | null = null;
  const tapE = async () => {
    await s.press([]);
    await s.page.keyboard.down('KeyE');
    await s.hold(220);
    await s.page.keyboard.up('KeyE');
  };
  const enemyDistances = (e: Eyes) => e.enemies.filter(b => b.drawn && b.hp > 0 && !b.corpse).map(b => b.d);

  const execute = async (e: Eyes, step: MountStep, ring: Point | null): Promise<boolean> => {
    if (!step) return false;
    if (step.action === 'dismount' || step.action === 'mount') {
      s.log({
        [step.action]: step.action === 'dismount' ? step.reason : step.mount,
        level: e.level,
        tick: e.tick,
        at: e.player && { x: +e.player.x.toFixed(1), z: +e.player.z.toFixed(1) },
      });
      await tapE();
      bike.reset();
      await s.hold(250);
      return true;
    }
    if (step.action === 'walk-to-mount') {
      const [from, to] = await s.page.evaluate(
        ({ p, m }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(m, 'player')],
        { p: { x: e.player!.x, z: e.player!.z }, m: step.mount },
      );
      await s.press(s.wasdToward(e, e.view.w / 2 + to.x - from.x, e.view.h / 2 + to.y - from.y));
      await s.hold(200);
      return true;
    }
    // Ride: steer the bike's local controls toward the next street-route point (or straight at the ring).
    const m = e.mount!;
    const goal = (ring && (await routePoint(s.page, ring))) ?? ring;
    if (!goal) {
      await s.press([]);
      await s.hold(150);
      return true;
    }
    if (ring && (!routeLogged || Math.hypot(ring.x - routeLogged.x, ring.z - routeLogged.z) > 8)) {
      routeLogged = { ...ring };
      s.assist('mount-route', { mount: m.kind, from: { x: +m.x.toFixed(1), z: +m.z.toFixed(1) }, ring });
    }
    await bike.drive({ ...e, driving: { id: m.id, x: m.x, z: m.z, yaw: m.heading, speed: m.speed, forwardSpeed: m.speed } }, goal);
    await s.hold(120);
    return true;
  };

  return {
    /** Mounted on a bicycle/motorbike: ride, or get off for the last metres, an interaction, a blocking crowd or no headway. */
    async ride(e: Eyes, ring: Point | null, ringDist: number | null): Promise<boolean> {
      if (!e.mount) return false;
      const step = rider.mounted({
        nowMs: Date.now(),
        speed: e.mount.speed,
        ring,
        ringDist,
        interaction: objectivePrompt(e.prompt, ringDist),
        enemyDistances: enemyDistances(e),
      });
      return execute(e, step, ring);
    },
    /** In a car: the level's vehicle route or the ring. On foot: walk back to a visible parked bike for a long ride. */
    async vehicleOrRemount(e: Eyes, ring: Point | null, ringDist: number | null, run: { assists: number }): Promise<boolean> {
      if (e.driving) {
        const handled = await s
          .navigationPolicies(e.level)
          .act({ phase: 'vehicle-route', eyes: e, services: { ring, run, assist: s.assist, drive: s.drive } });
        if (!handled) {
          if (ring) await s.drive(e, ring);
          else await s.press([]);
        }
        await s.hold(120);
        return true;
      }
      if (!e.player || e.mount) return false;
      const p = e.parkedMount;
      const step = rider.onFoot({
        nowMs: Date.now(),
        ring,
        ringDist,
        enemyDistances: enemyDistances(e),
        parked: p ? { id: p.id, x: p.x, z: p.z, d: p.d, fallen: p.fallen } : null,
      });
      return execute(e, step, ring);
    },
    reset() {
      bike.reset();
      rider.reset();
      routeLogged = null;
    },
  };
}
