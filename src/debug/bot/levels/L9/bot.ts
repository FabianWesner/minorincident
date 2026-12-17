/** Owns the level's QA input policy, built from the shared walker and combat helpers. */
import type { BotFactory } from '../../contract';
import type { EntitySnapshot } from '../../../../sim/world/types';
import { emptyInput, type InputFrame } from '../../../../core/InputFrame';
import { crossing, crossingRouteLength } from '../../../../content/districts/crossing';
import type { Point } from '../../../../content/districts/types';
import type { SimWorld } from '../../../../sim/root/SimWorld';
import { downed } from '../../../../sim/combat/Damage';
import { weaponKey } from '../../../../data/weaponKeys';
import { trainNear, legS, trainTuning } from '../../../../levels/L9/driving/trainLoop';
import { l9Course } from '../../../../levels/L9/data';
import { l9Of } from '../../../../levels/L9/access';
import { dHypot, dAtan2, dSin, dCos } from '../../../../core/deterministicMath';

/** Ordinary keyboard policy: follow a route, avoid heavy bodies, shake boarders,
 * defend stopped hatches and complete the scripted ending. No simulation writes. */
export class LevelNineBot {
  private index = 1;
  private avoid: { x: number; z: number; until: number } | null = null;
  private blockedAt: number | null = null;
  private reverseUntil = 0;
  /** Reverse on the lock opposite to the last forward steer (three-point turn); a fixed +0.6 undid right turns. */
  private reverseSteer = 0.6;
  private lastSteer = 0;
  private previousPosition: { x: number; z: number } | null = null;
  readonly path: readonly Point[];
  readonly length: number;
  constructor(
    private readonly w: SimWorld,
    routeId = 'road',
    detour = false,
    private readonly throttle = 0.7,
    readonly profile = 'complete',
  ) {
    const route = crossing.routes.find(r => r.id === routeId);
    if (!route) throw new Error(`Unknown L9 route ${routeId}`);
    // A long straight aimed only at its far end can retain a corner-cutting offset
    // for hundreds of metres. Guide the risky route through its authored encounter
    // anchors; the explicitly safe detour keeps its existing trace.
    const base = detour
      ? route.detour
      : route.points.flatMap((a, i, points) => {
          const b = points[i + 1];
          if (!b) return [a];
          const dx = b[0] - a[0],
            dz = b[1] - a[1],
            length = dHypot(dx, dz);
          const along = (p: Point) => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / length;
          return [
            a,
            ...route.risks
              .filter(p => along(p) > 0 && along(p) < length && Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length < 1)
              .sort((p, q) => along(p) - along(q)),
          ];
        });
    // The safe completion driver keeps to its detour; the risky driver takes the jumps head on:
    // a straight run-up on the ramp axis and full throttle from 45 m before the lip to the landing.
    this.path = detour
      ? base
      : base.flatMap((a, i, points) => {
          const b = points[i + 1];
          if (!b) return [a];
          const ramps = l9Course.ramps
            .filter(r => r.x - 30 > a[0] && r.x + 22 < b[0] && Math.abs(r.z - a[1]) < 6)
            .sort((p, q) => p.x - q.x);
          return [
            a,
            ...ramps.flatMap(
              r =>
                [
                  [r.x - 30, r.z],
                  [r.x + 24, r.z],
                ] as Point[],
            ),
          ];
        });
    this.length = crossingRouteLength(this.path);
  }
  get finished(): boolean {
    return l9Of(this.w.systems.missions)?.state.finished ?? false;
  }
  /** Share of the route length passed (0..1): finished segments plus the car's projection on the current one. */
  progress(): number {
    const car = l9Of(this.w.systems.missions) && this.w.entities.get(l9Of(this.w.systems.missions)!.state.carId),
      a = this.path[this.index - 1],
      b = this.path[this.index];
    const done = crossingRouteLength(this.path.slice(0, this.index)),
      seg = dHypot(b[0] - a[0], b[1] - a[1]) || 1;
    const along = car ? ((car.transform.x - a[0]) * (b[0] - a[0]) + (car.transform.z - a[1]) * (b[1] - a[1])) / seg : 0;
    return Math.min(1, (done + Math.max(0, Math.min(seg, along))) / this.length);
  }
  /** 6 m on straights, up to 16 m before a right-angle bend at waypoint `i`. */
  private switchRadius(i: number): number {
    const a = this.path[i - 1],
      b = this.path[i],
      c = this.path[i + 1];
    if (!a || !c) return 6;
    const turn = Math.abs(
      dAtan2(
        dSin(dAtan2(c[1] - b[1], c[0] - b[0]) - dAtan2(b[1] - a[1], b[0] - a[0])),
        dCos(dAtan2(c[1] - b[1], c[0] - b[0]) - dAtan2(b[1] - a[1], b[0] - a[0])),
      ),
    );
    return 6 + 10 * Math.min(1, turn / (Math.PI / 2));
  }
  sample(): InputFrame {
    const w = this.w,
      f = emptyInput(),
      l9 = l9Of(w.systems.missions);
    const car = l9 && w.entities.get(l9.state.carId);
    if (!car || this.profile === 'idle' || this.finished) return f;
    if (this.previousPosition && dHypot(car.transform.x - this.previousPosition.x, car.transform.z - this.previousPosition.z) > 25) {
      this.avoid = null;
      this.reverseUntil = 0;
      this.blockedAt = null;
    }
    this.previousPosition = { x: car.transform.x, z: car.transform.z };
    if (l9.state.phase !== 'driving') return f;
    const driving = l9.driving.state;
    if (l9.driving.hatch) return this.coverFromHatch(f, car, driving);
    // A slow reverse is not a new block: counting it chained 90-tick reverses forever (--zero crept backwards 200 m).
    if (!l9.driving.holding(car.id) && car.vehicle!.speed < 1 && w.tick >= this.reverseUntil) this.blockedAt ??= w.tick;
    else this.blockedAt = null;
    if (this.blockedAt !== null && w.tick - this.blockedAt >= 90) {
      this.reverseUntil = w.tick + 90;
      this.blockedAt = null;
      this.avoid = null;
      this.reverseSteer = this.lastSteer > 0.1 ? -0.6 : 0.6;
    }
    if (w.tick < this.reverseUntil) {
      f.drive = { throttle: -0.8, steer: this.reverseSteer };
      return f;
    }
    // Keep the short bridge departure aligned. Repeated handbrake shakes here
    // turn the APC off the bridge lane while the pursuing bus keeps ramming it.
    if (!driving.evacuationDone && car.vehicle!.attached.length && car.vehicle!.speed > 2.25) {
      f.drive = { throttle: 0.4, steer: w.tick % 120 < 60 ? 1 : -1 };
      f.handbrake = true;
      return f;
    }
    const p = car.transform;
    // Switch to the next waypoint earlier before a sharp bend: the 6 t APC's turning circle otherwise overshoots the corner by
    // ~8 m and wedges it against the dressed verge (fork corner (-450, 0) of the road detour: utility pole + bush, T-E31-20).
    while (
      this.index < this.path.length - 1 &&
      dHypot(this.path[this.index][0] - p.x, this.path[this.index][1] - p.z) < this.switchRadius(this.index)
    )
      this.index++;
    // Camp is beyond the final bend; never turn back into the horde to visit
    // that approach waypoint after the evacuation has already completed.
    if (driving.evacuationDone) this.index = this.path.length - 1;
    let target: Point = this.path[this.index];
    let recoveringRoute = false;
    if (!driving.evacuationDone) {
      const a = this.path[this.index - 1],
        b = this.path[this.index],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        length2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / length2));
      const nearest: Point = [a[0] + dx * t, a[1] + dz * t];
      if (dHypot(p.x - nearest[0], p.z - nearest[1]) > 12) {
        target = nearest;
        recoveringRoute = true;
        this.avoid = null;
      }
    }
    if (driving.evacuationDone) {
      // Leave straight for the bridge at full power. Waypoint dances and a
      // part-throttle turn-in-place leave the APC crawling next to the gate
      // while the pursuing bus and the horde close in (r23-skilledreg: low
      // tier L9 stalled at 0.3 m/s for 600 s and was mobbed).
      target = [l9Course.bridge.x + 4, 0];
    }
    // The APC cannot turn sharply enough from the old x=405 trigger when the
    // evacuation gate is closed at x=440; it stalls against the barrier first.
    // Begin the same side approach one vehicle length earlier so every route
    // can reach the evac point without taking repeated stationary hull attacks.
    if (p.x > l9Course.gate.x - 55 && Math.abs(p.z) < 35 && !driving.evacuationDone) {
      const bay = this.approachBay(f, car, driving);
      target = bay.target;
      if (bay.frame) return bay.frame;
    }
    // Read nearby moving heavy bodies, just as the driver reads solid road
    // furniture. Ploughing into the same brute after every restart is not a
    // completion policy for the revised stop-on-impact mechanic.
    if (this.avoid && (w.tick >= this.avoid.until || dHypot(this.avoid.x - p.x, this.avoid.z - p.z) < 4)) this.avoid = null;
    if (driving.evacuationDone) this.avoid = null;
    if (!this.avoid && !driving.evacuationDone && !recoveringRoute) this.avoidBlocker(p, driving);
    if (this.avoid) target = [this.avoid.x, this.avoid.z];
    const dx = target[0] - p.x,
      dz = target[1] - p.z,
      want = -dAtan2(dz, dx);
    const delta = dAtan2(dSin(want - p.yaw), dCos(want - p.yaw));
    const ramp = l9Course.ramps.some(r => Math.abs(p.z - r.z) < 4 && p.x > r.x - 45 && p.x < r.x + 20);
    f.drive = {
      throttle: driving.evacuationDone || ramp || recoveringRoute || this.profile === 'complete' ? 1 : this.throttle,
      steer: Math.max(-1, Math.min(1, delta * 2)),
    };
    this.lastSteer = f.drive.steer;
    // l9-train: a careful driver waits at a crossing while its signals flash and the train comes (never stops on the rails).
    if (this.trainWait(car)) {
      f.drive = { throttle: 0, steer: f.drive.steer };
      f.brake = true;
      this.blockedAt = null;
    }
    this.gatling(f, car, driving);
    return f;
  }
  /** The next leg ahead is in reach and the train will be over her crossing point before the hull has cleared it. */
  private trainWait(car: EntitySnapshot): boolean {
    const p = car.transform,
      speed = Math.max(4, car.vehicle!.speed);
    for (const x of [trainTuning.x0, trainTuning.x1]) {
      const d = x - p.x - trainTuning.halfWidthM - 4;
      if (d < 0 || d > 35) continue;
      const clear = (d + trainTuning.halfWidthM * 2 + 12) / speed + 2;
      if (trainNear(this.w.tick, legS(x, p.z), clear, 12)) return true;
    }
    return false;
  }
  private firing = false;
  /** l9-fun-drive: the roof gatling fires at the nearest live infected ahead within 30 m (the driver keeps steering with the keys). */
  private gatling(f: InputFrame, car: EntitySnapshot, driving: L9DrivingState): void {
    const p = car.transform,
      c = dCos(p.yaw),
      s = -dSin(p.yaw);
    let best: EntitySnapshot | null = null,
      bestDistance = 30;
    for (const e of this.w.systems.infected!.active) {
      if (e.hidden || e.infected?.hidden || e.health.current <= 0 || e.id === driving.megaId) continue;
      const dx = e.transform.x - p.x,
        dz = e.transform.z - p.z,
        d = dHypot(dx, dz);
      if (d < bestDistance && dx * c + dz * s > 0.3 * d) {
        best = e;
        bestDistance = d;
      }
    }
    const firing = !!best && !this.w.systems.vehicleGun?.locked;
    if (best && firing) {
      f.aimPoint = { x: best.transform.x, z: best.transform.z };
      f.left = { down: !this.firing, held: true, up: false };
    }
    this.firing = firing;
  }
  /** Read a heavy body, a thrown block, the leaking tanker or the stopped bus ahead and steer around it for four seconds. */
  private avoidBlocker(p: EntitySnapshot['transform'], driving: L9DrivingState): void {
    const w = this.w;
    const c = dCos(p.yaw),
      s = dSin(p.yaw);
    const heavy =
      p.x < 405
        ? w.systems.infected!.active.find(e => {
            const dx = e.transform.x - p.x,
              dz = e.transform.z - p.z,
              ahead = dx * c - dz * s;
            return (
              !e.hidden &&
              !e.infected?.hidden &&
              e.health.current > 0 &&
              ['infected.brute', 'infected.armored', 'infected.riot', 'infected.elephant'].includes(e.archetype) &&
              ahead > 4 &&
              ahead < 25 &&
              Math.abs(dx * s + dz * c) < 6
            );
          })
        : undefined;
    const bus = driving.busStoppedAt !== null ? w.entities.get(driving.busId) : undefined;
    const dx = (bus?.transform.x ?? p.x) - p.x,
      dz = (bus?.transform.z ?? p.z) - p.z;
    const ahead = dx * c - dz * s;
    // A thrown concrete block is a wall: read it like a brute. Light debris is ploughed through.
    const block =
      p.x < 405
        ? w.systems.vehicles!.obstacles.items.find(o => {
            const ox = o.entity.transform.x - p.x,
              oz = o.entity.transform.z - p.z,
              oa = ox * c - oz * s;
            return !o.light && !o.broken && !o.airborne && oa > 4 && oa < 22 && Math.abs(ox * s + oz * c) < 4.5;
          })?.entity
        : undefined;
    // The leaking tanker sits in the overpass landing lane: pass it (near miss) instead of parking on it.
    const tanker = driving.tankerExploded ? undefined : w.entities.get(driving.tankerId);
    const tx = (tanker?.transform.x ?? p.x) - p.x,
      tz = (tanker?.transform.z ?? p.z) - p.z,
      tAhead = tx * c - tz * s;
    const fuel = tanker && tAhead > 2 && tAhead < 26 && Math.abs(tx * s + tz * c) < 6 ? tanker : undefined;
    const blocker = heavy ?? block ?? fuel ?? (bus && ahead > 3 && ahead < 24 && Math.abs(dx * s + dz * c) < 6 ? bus : undefined);
    if (blocker) {
      const side = (blocker.transform.x - p.x) * s + (blocker.transform.z - p.z) * c >= 0 ? -1 : 1,
        clearance = blocker === bus || blocker === fuel ? 6 : 4.5;
      this.avoid = { x: blocker.transform.x + s * side * clearance, z: blocker.transform.z + c * side * clearance, until: w.tick + 240 };
    }
  }
  /** From the hatch: brake and shoot (MG at range, shotgun close), hull climbers first, then whatever threatens the walking crew. */
  private coverFromHatch(f: InputFrame, car: EntitySnapshot, driving: L9DrivingState): InputFrame {
    const w = this.w;
    f.brake = true;
    f.selectedWeaponKey = weaponKey('weapon.army-mg');
    const origin = w.entities.get(1)!.transform;
    const humans = [
      origin,
      ...driving.roster
        .map(id => w.entities.get(id))
        .filter(e => e?.civilian && !e.hidden && !e.passengerOf && e.health.current > 0 && !e.infected)
        .map(e => e!.transform),
    ];
    const risk = (p: { x: number; z: number }) => Math.min(...humans.map(h => dHypot(p.x - h.x, p.z - h.z)));
    // A climbing body will bite the courier even after the hatch closes.
    // Clear those visible hull attackers before covering the walking crew.
    const target = w.systems
      .infected!.active.filter(
        e =>
          !e.hidden &&
          !e.infected?.hidden &&
          (e.health.current > 0 || (downed(e) && risk(e.transform) >= 8)) &&
          e.id !== driving.megaId &&
          dHypot(e.transform.x - origin.x, e.transform.z - origin.z) < 40,
      )
      .sort((a, b) => Number(b.attachedTo === car.id) - Number(a.attachedTo === car.id) || risk(a.transform) - risk(b.transform))[0];
    if (target) {
      const dx = target.transform.x - origin.x,
        dz = target.transform.z - origin.z,
        length = dHypot(dx, dz) || 1;
      f.selectedWeaponKey = weaponKey(length < 8 ? 'weapon.shotgun' : 'weapon.army-mg');
      /* no launcher in L9: MG at range, shotgun close */ f.aim = { x: dx / length, z: dz / length };
      f.aimPoint = { x: target.transform.x, z: target.transform.z };
      f.aimSource = 'keyboard';
      f.activeAttack = true;
      f.left = { down: true, held: true, up: false };
    }
    return f;
  }
  /** The evacuation bay: round the closed gate's side, then ease into the bay (braking inside, backing in after an overshoot). */
  private approachBay(f: InputFrame, car: EntitySnapshot, driving: L9DrivingState): { target: Point; frame?: InputFrame } {
    const p = car.transform;
    let target: Point;
    if (driving.gateClosed && p.x < l9Course.gate.x + 4) target = [l9Course.gate.x + 6, l9Course.gate.sideZ];
    else target = [l9Course.evacuation.x, l9Course.evacuation.z + l9Course.evacuation.radius - 2];
    const distance = dHypot(target[0] - p.x, target[1] - p.z);
    // Ease in: at the old .6 x distance the floor-speed APC (11 m/s, bus ramming behind) orbited the bay at full lock and
    // slipped round the end of the bridge-gate wall (seed 1). Arrive at <= 0.35 x distance m/s.
    if (
      target[0] === l9Course.evacuation.x &&
      (distance < l9Course.evacuation.radius - 1 || car.vehicle!.speed > Math.max(2, distance * 0.35))
    ) {
      f.brake = true;
      return { target, frame: f };
    }
    // Overshot the bay (a fast floor-speed arrival, r32-l9fun --zero): back straight into it instead of a turn-in-place
    // between the bridge gate and the trucks, where the horde boarded the circling hull for minutes.
    if (
      target[0] === l9Course.evacuation.x &&
      p.x > l9Course.evacuation.x + 3 &&
      p.x < 471 &&
      dCos(p.yaw) > 0.3 &&
      car.vehicle!.speed < 4
    ) {
      const back = dAtan2(dSin(-dAtan2(p.z - target[1], p.x - target[0]) - p.yaw), dCos(-dAtan2(p.z - target[1], p.x - target[0]) - p.yaw));
      f.drive = { throttle: -0.7, steer: Math.max(-1, Math.min(1, -back * 2)) };
      return { target, frame: f };
    }
    return { target: target! };
  }
}

type L9DrivingState = NonNullable<ReturnType<typeof l9Of>>['driving']['state'];

/** Browser/debug factory for this level's supported policies. */
export const qaBot = { id: 'L9', create: ((world, policy) => new LevelNineBot(world, 'road', true, 0.7, policy)) as BotFactory };
