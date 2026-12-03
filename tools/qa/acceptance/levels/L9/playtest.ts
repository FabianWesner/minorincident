/** Owns the L9 decisions and observations used by real-input playtest sessions. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import type { Game } from '../../../../../src/game/Game';
import { l9Of } from '../../../../../src/levels/L9/access';
import { crossing } from '../../../../../src/content/districts/crossing';
import { l9Course, l9Groups } from '../../../../../src/levels/L9/data';
import type { SessionOptions } from '../../../../playtest/types';
import type { Eyes } from '../../../../playtest/eyes';
import type { VehicleRecovery, VehicleRouteRecovery } from '../../../../playtest/driving';

/** Drives the L9 APC using its visible heading and route recovery input. */
export async function drive(
  e: Eyes,
  goal: { x: number; z: number },
  ctx: {
    vehicleRecovery: VehicleRecovery;
    vehicleRouteRecovery: VehicleRouteRecovery;
    log: (entry: object) => void;
    press: (keys: string[]) => Promise<void>;
  },
): Promise<boolean> {
  const { vehicleRecovery, vehicleRouteRecovery, log, press } = ctx;
  if (e.driving) {
    // The APC exposes its heading directly. Inferring steering from recent
    // velocity flips the sign after a ram/reverse and can circle forever.
    // Keyboard driving is vehicle-relative (src/sim/vehicles/Vehicles.ts): W gas, S brake/reverse, A steers the
    // vehicle's own left, D right. Steer toward the lookahead point by comparing it with the heading.
    const car = e.driving,
      now = Date.now(),
      recovery = vehicleRecovery.keys(car, now) ?? vehicleRouteRecovery.keys(car, goal, now);
    if (recovery) {
      log({ l9RouteRecovery: { tick: e.tick, keys: recovery, car: { x: car.x, z: car.z }, goal } });
      await press(recovery);
      return true;
    }
    const want = -Math.atan2(goal.z - car.z, goal.x - car.x);
    const delta = Math.atan2(Math.sin(want - car.yaw), Math.cos(want - car.yaw));
    await press(['KeyW', ...(Math.abs(delta) > 0.08 ? [delta > 0 ? 'KeyA' : 'KeyD'] : [])]);
    return true;
  }
  return false;
}

/** Builds the authored road waypoints and the visible bridge detour for the APC. */
export function routePath(options: SessionOptions): [number, number][] | undefined {
  const l9Route = crossing.routes.find(r => r.id === options.l9Route);
  return (
    options.l9Waypoints ??
    l9Route?.points.flatMap((a, i, points) => {
      const b = points[i + 1];
      if (!b) return [a];
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.hypot(dx, dz);
      const along = (p: readonly number[]) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length;
      // The shortcut joins west of the closed bridgehead gate. Follow its visible
      // north-side opening instead of repeatedly driving into the barrier.
      const gateDetour: [number, number][] =
        options.l9Route === 'dry-shortcut' && a[0] < 440 && b[0] >= 450 && a[1] < 11
          ? [
              [425, 18],
              [450, 18],
            ]
          : [];
      return [
        a,
        ...l9Groups
          .filter(g => g.route === options.l9Route)
          .map(g => g.at)
          .filter(p => along(p) > 0 && along(p) < length && Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length < 1)
          .sort((p, q) => along(p) - along(q)),
        ...gateDetour,
      ];
    })
  );
}

/** Follows the authored APC route and switches to the live bridge objective. */
export async function followRoute(
  e: Eyes,
  ctx: {
    l9Path: [number, number][] | undefined;
    state: { waypoint: number; routeLogged: boolean; bridgeRouteLogged: boolean };
    route: SessionOptions['l9Route'];
    ring: { x: number; z: number } | null;
    run: { assists: number };
    assist: (what: string, data?: object) => void;
    drive: (eyes: Eyes, goal: { x: number; z: number }) => Promise<void>;
  },
): Promise<boolean> {
  const { l9Path, state, route, ring, run, assist, drive } = ctx;
  if (l9Path && e.driving) {
    if (!state.routeLogged) {
      state.routeLogged = true;
      run.assists++;
      assist('L9 authored map route', {
        route: route ?? 'open crossing clearance waypoints',
        input: 'physical WASD; no world writes',
        waypoints: l9Path,
      });
    }
    const car = e.driving;
    while (state.waypoint < l9Path.length - 1) {
      const a = l9Path[state.waypoint - 1],
        b = l9Path[state.waypoint],
        c = l9Path[state.waypoint + 1];
      const angle = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      const turn = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
      const passed =
        (car.x - b[0]) * (b[0] - a[0]) + (car.z - b[1]) * (b[1] - a[1]) > 0 &&
        Math.abs((car.x - b[0]) * (b[1] - a[1]) - (car.z - b[1]) * (b[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]) < 18;
      if (!passed && Math.hypot(b[0] - car.x, b[1] - car.z) >= 6 + 10 * Math.min(1, turn / (Math.PI / 2))) break;
      state.waypoint++;
    }
    // Vehicle-relative keyboard driving (see drive()).
    // The authored approach route ends beyond the bridgehead. Once the evacuation
    // switches the HUD to the bridge objective, use that live objective instead
    // of continuing to the road endpoint (which leaves the APC circling the horde).
    const bridgeObjective = /drive onto the bridge/i.test(e.objective);
    if (bridgeObjective && !state.bridgeRouteLogged) {
      state.bridgeRouteLogged = true;
      assist('L9 bridge objective route', {
        marker: ring ? [ring.x, ring.z] : null,
        fallback: [l9Course.bridgeGate.x - 2, 0],
        oldRouteEndpoint: l9Path.at(-1),
      });
    }
    const goal = bridgeObjective
      ? ring
        ? ([ring.x, ring.z] as [number, number])
        : ([l9Course.bridgeGate.x - 2, 0] as [number, number])
      : l9Path[state.waypoint];
    await drive(e, { x: goal[0], z: goal[1] });
    return true;
  }
  return false;
}

/** Records the delayed evacuation census without changing the route or combat state. */
export async function auditEvacuation(page: Page, log: (entry: object) => void): Promise<void> {
  // Read-only L9 evacuation census for delayed handovers. It samples the
  // survivor's ordinary combat/route state without steering or mutating it.
  if (process.env.PLAYTEST_L9_EVAC_AUDIT === '1')
    log({
      l9EvacuationObserver: await page.evaluate(evacuationCensus, l9Course.evacuation.defendTicks).catch(() => null),
    });
}

function evacuationCensus(defendTicks: number) {
  const w = (window.__SCENE__ as unknown as { game: Game }).game.world,
    l9 = l9Of(w.systems.missions),
    s = l9?.driving.state;
  if (!l9 || !s) return null;
  const auditWindow = window as unknown as {
    __l9GrabAudit?: {
      world: unknown;
      samples: { tick: number; id: number; entered: number; attacker: number }[];
      maxAgeTicks: number;
    };
  };
  if (auditWindow.__l9GrabAudit?.world !== w) {
    const audit = (auditWindow.__l9GrabAudit = {
      world: w,
      samples: [] as { tick: number; id: number; entered: number; attacker: number }[],
      maxAgeTicks: 0,
    });
    w.events.on('sim.tick', () => {
      if (s.evacuationAt === null || w.tick < s.evacuationAt + defendTicks || s.evacuationDone) return;
      for (const id of s.roster) {
        const c = w.entities.get(id)?.civilian;
        if (id === s.samId || c?.state !== 'grabbed') continue;
        audit.maxAgeTicks = Math.max(audit.maxAgeTicks, w.tick - c.entered);
        if (audit.samples.length < 12000) audit.samples.push({ tick: w.tick, id, entered: c.entered, attacker: c.attacker });
      }
    });
  }
  const defenseCompleteAt = s.evacuationAt === null ? null : s.evacuationAt + defendTicks;
  const defenseComplete = defenseCompleteAt !== null && w.tick >= defenseCompleteAt;
  const census = s.roster
    .filter(id => id !== s.samId)
    .map(id => {
      const a = w.entities.get(id);
      return {
        id,
        key: a?.civilian?.survivor?.key ?? null,
        alive: !!a && a.health.current > 0 && !a.infected && !a.infection,
        hp: a?.health.current ?? null,
        infected: !!a?.infected || !!a?.infection,
        evacuated: s.evacuated.includes(id),
        aboard:
          !!a?.passengerOf ||
          s.trucks.some(truckId =>
            w.entities.get(truckId)?.vehicle?.passengers?.some(passenger => passenger.id === id && passenger.phase === 'seated'),
          ),
        state: a?.civilian?.state ?? null,
      };
    });
  return {
    grabAudit: { maxAgeTicks: auditWindow.__l9GrabAudit!.maxAgeTicks, samples: auditWindow.__l9GrabAudit!.samples },
    tick: w.tick,
    phase: l9.state.phase,
    evacuationAt: s.evacuationAt,
    defenseCompleteAt,
    defenseComplete,
    evacuationDone: s.evacuationDone,
    evacuated: [...s.evacuated],
    evacuating: [...s.evacuating],
    truckEntering: { ...s.walk?.entering },
    infected: w.systems
      .infected!.active.filter(
        a =>
          a.health.current > 0 &&
          Math.hypot(a.transform.x - w.entities.get(1)!.transform.x, a.transform.z - w.entities.get(1)!.transform.z) < 15,
      )
      .map(a => ({
        id: a.id,
        archetype: a.archetype,
        hp: a.health.current,
        at: { ...a.transform },
        state: a.infected!.state,
        attachedTo: a.attachedTo,
        motion: a.motion,
        targetId: a.infected!.heardTargetId,
        scripted: a.infected!.scripted,
        goal: a.infected!.goal,
        pathIndex: a.infected!.pathIndex,
        pathLength: a.infected!.path.length,
        special: a.infected!.specialAttack,
        vehicleContact: w.entities.get(l9.state.carId)?.vehicle?.apcContacts?.infected[a.id],
      })),
    census,
    survivors: s.roster
      .filter(id => id !== s.samId)
      .map(id => {
        const a = w.entities.get(id)!;
        return {
          id,
          key: a.civilian?.survivor?.key,
          hp: a.health.current,
          infected: !!a.infected || !!a.infection,
          hidden: a.hidden,
          at: { x: a.transform.x, z: a.transform.z },
          passengerOf: a.passengerOf,
          state: a.civilian?.state,
          stateEnteredAt: a.civilian?.entered,
          grabAgeTicks: a.civilian?.state === 'grabbed' ? w.tick - a.civilian.entered : null,
          attacker: a.civilian?.attacker,
          knockedUntil: a.civilian?.knockedUntil,
          routeGoal: a.civilian?.goal,
          routeIndex: a.civilian?.pathIndex,
          routeLength: a.civilian?.path.length,
          nearestTruck: s.trucks
            .map(truck => {
              const t = w.entities.get(truck)!;
              return { id: truck, d: Math.hypot(t.transform.x - a.transform.x, t.transform.z - a.transform.z) };
            })
            .sort((x, y) => x.d - y.d)[0],
        };
      }),
    guards: s.soldiers
      .filter(id => id !== s.samId)
      .map(id => {
        const a = w.entities.get(id)!;
        return { id, hp: a.health.current, at: { x: a.transform.x, z: a.transform.z }, attacker: a.civilian?.attacker };
      }),
  };
}

/** The crossing cannot be skipped before its crash and crawl handover. */
export const stalledObjective = {
  kind: 'mandatory-crossing-stalled',
  text: 'The crossing must finish its real crash and crawl before handover; stopping instead of skipping the sequence',
};

/** Installs the opt-in APC tilt observer on the current world. */
export async function observeTilt(page: Page): Promise<void> {
  if (process.env.PLAYTEST_APC_TILT === '1')
    await page.evaluate(disableTilt => {
      const w = (window.__SCENE__ as unknown as { game: Game }).game.world;
      const scope = window as unknown as {
        __apcTiltWorld?: unknown;
        __apcTilt?: { samples: number; maxRoll: number; maxPitch: number; firstOver20: unknown; wheelTravel: number };
      };
      if (scope.__apcTiltWorld === w || w.scenario !== 'L9') return;
      scope.__apcTiltWorld = w;
      if (disableTilt) {
        const car = l9Of(w.systems.missions) && w.systems.vehicles?.cars.get(l9Of(w.systems.missions)!.state.carId);
        if (car) car.physics.stabilizeTilt = () => {};
      }
      const audit = (scope.__apcTilt ??= { samples: 0, maxRoll: 0, maxPitch: 0, firstOver20: null, wheelTravel: 0 });
      w.events.on('sim.tick', () => {
        const l9 = l9Of(w.systems.missions),
          car = l9 && w.systems.vehicles?.cars.get(l9.state.carId);
        if (!car || l9!.state.phase !== 'driving') return;
        const q = car.physics.body.rotation();
        const roll = Math.atan2(2 * (q.w * q.x - q.y * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
        const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.w * q.z + q.x * q.y))));
        audit.samples++;
        audit.maxRoll = Math.max(audit.maxRoll, Math.abs(roll));
        audit.maxPitch = Math.max(audit.maxPitch, Math.abs(pitch));
        audit.wheelTravel = Math.max(
          audit.wheelTravel,
          ...car.physics.wheels.map(wheel => Math.abs(wheel.suspension - car.physics.def.suspension)),
        );
        if (!audit.firstOver20 && Math.max(Math.abs(roll), Math.abs(pitch)) >= Math.PI / 9)
          audit.firstOver20 = {
            tick: w.tick,
            roll,
            pitch,
            position: { ...car.entity.transform },
            velocity: car.physics.body.linvel(),
            contacts: car.physics.wheels.map(wheel => wheel.contact),
          };
      });
    }, process.env.PLAYTEST_APC_DISABLE_TILT === '1');
}

/** Installs the opt-in controlled death on an actual rail stall. */
export async function installStallDeath(page: Page): Promise<void> {
  // Deterministic mortal retry coverage for the PO's rail-hatch soft lock. The
  // APC is still driven only by real keyboard input; the controlled lethal
  // hit fires on the first actual rail stall and the same driver continues.
  if (process.env.PLAYTEST_L9_STALL_DEATH === '1')
    await page.evaluate(() => {
      const game = (window.__SCENE__ as unknown as { game: Game }).game,
        w = game.world,
        log: unknown[] = [];
      (window as unknown as { __qaL9StallDeath: unknown[] }).__qaL9StallDeath = log;
      window.__SS__!.cheats.god(false);
      let killed = false,
        checkpoint = w.systems.missions?.state.checkpoint;
      w.events.on('sim.tick', () => {
        const next = w.systems.missions?.state.checkpoint;
        if (next !== checkpoint) {
          checkpoint = next;
          log.push({ type: 'checkpoint', tick: w.tick, checkpoint });
        }
        const l9 = l9Of(w.systems.missions);
        if (
          !killed &&
          l9 &&
          l9.driving.state.stallAt !== null &&
          !l9.driving.state.restarted &&
          (w.entities.get(1)?.health.current ?? 0) > 0
        ) {
          killed = true;
          log.push({ type: 'rail-stall-death', tick: w.tick, checkpoint, player: { ...w.entities.get(1)!.transform } });
          w.systems.player!.damage(1000, w.tick, true);
        }
      });
      w.events.on('player.respawned', () =>
        log.push({
          type: 'respawn',
          tick: w.tick,
          checkpoint: w.systems.missions?.state.checkpoint,
          player: { ...w.entities.get(1)!.transform },
          activeVehicle: w.systems.vehicles?.active,
        }),
      );
    });
}

/** Writes the rail-stall diagnostic receipt when requested. */
export async function writeStallDeath(page: Page, out: string, tag: string): Promise<void> {
  if (process.env.PLAYTEST_L9_STALL_DEATH === '1')
    writeFileSync(join(out, `${tag}-l9-stall-death.json`), JSON.stringify(await page.evaluate('window.__qaL9StallDeath ?? []'), null, 2));
}

/** Writes the cleanupTilt diagnostic artifact during session cleanup. */
export async function cleanupTilt(page: Page, out: string, tag: string, log: (entry: object) => void): Promise<void> {
  if (process.env.PLAYTEST_APC_TILT === '1' && !page.isClosed()) {
    await page
      .evaluate('window.__apcTilt')
      .then(data => writeFileSync(join(out, `${tag}-apc-tilt.json`), JSON.stringify(data)))
      .catch(error => log({ apcTiltAuditError: String(error) }));
  }
}

/** Keeps the authored vehicle route and waypoint progress within this session. */
export function createDrivingRoute(options: SessionOptions) {
  const l9Path = routePath(options);
  const state = { waypoint: 1, routeLogged: false, bridgeRouteLogged: false };
  return (eyes: Eyes, ctx: Omit<Parameters<typeof followRoute>[1], 'l9Path' | 'state' | 'route'>) =>
    followRoute(eyes, { ...ctx, l9Path, state, route: options.l9Route });
}

/** Allows the mounted player to fire while defending the stopped vehicle. */
export const canShootVehicleObjective = (objective: string): boolean => /hold the hatch|hold out/i.test(objective);
