/**
 * Group metrics of the figure probe: how the people who walk with the courier (following survivors, squad allies) move
 * as a group. Read-only; sampled 10 times a second by probe.ts while the courier is on foot. Followers on a deliberate
 * arena wait are left out; other holds (a queue, a seat) are still counted, so read L6 with that in mind.
 *
 *  - backAndForth  episodes of four or more travel reversals within 3 s (a follower shuffling on the spot)
 *  - stopGo        a walking follower stops dead while the courier keeps running and it is more than 3.5 m behind
 *  - jams          2 s windows in which a follower more than 8 m behind a running courier nets under 0.3 m (door,
 *                  corridor, queue)
 *  - inHerLane     samples with a follower 0.3-2 m straight ahead of a running courier (in her way)
 *  - inHerFire     samples with a follower 0.5-6 m in front of an attacking courier, within 0.5 m of her facing line
 *  - lagM          distance to the courier, all follower samples (median, p95)
 *  - spacingM      distance to the nearest other follower (minimum, 5th percentile, median)
 *  - regroupS      seconds from the end of a fight until four in five followers are within 7 m of her
 */
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../src/sim/world/types';

interface Track {
  x: number;
  z: number;
  dx: number;
  dz: number;
  flips: number[];
  shuffling: boolean;
  movingSamples: number;
  stopped: boolean;
  ax: number;
  az: number;
  at: number;
}
export interface GroupFinding {
  kind: 'backAndForth' | 'stopGo' | 'jam';
  id: number;
  tick: number;
  x: number;
  z: number;
  lag: number;
}
export interface GroupReport {
  followerSeconds: number;
  backAndForth: number;
  stopGo: number;
  /** Of the stop-go events: the follower still asked for more than 1 m/s (bodies or geometry stopped it). */
  stopGoBlocked: number;
  jams: number;
  inHerLane: number;
  /** Samples with a follower 0.5-6 m straight in front of the courier (within 0.5 m of her facing line) while she attacks. */
  inHerFire: number;
  lagM: { median: number; p95: number };
  spacingM: { min: number; p05: number; median: number };
  regroupS: { count: number; median: number; max: number };
  findings: GroupFinding[];
}

const pick = (sorted: number[], q: number) =>
  sorted.length ? +sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))].toFixed(2) : 0;
export const isFollower = (e: EntitySnapshot): boolean => {
  const c = e.civilian;
  if (!c || e.hidden || e.corpse || e.health.current <= 0 || e.passengerOf != null) return false;
  if (['down', 'finished', 'infected', 'rising', 'grabbed', 'bitten'].includes(c.state)) return false;
  // A deliberate wait outside an arena is not following (the probe cannot ask the level's plan: resolving it is not
  // free of side effects in every level).
  if (c.survivor?.arenaWait || (c.ally as { arenaWait?: boolean } | undefined)?.arenaWait) return false;
  return c.survivor?.mode === 'follow' || !!c.ally?.follow;
};

export class GroupProbe {
  private readonly tracks = new Map<number, Track>();
  private readonly lags: number[] = [];
  private readonly spacings: number[] = [];
  private readonly regroups: number[] = [];
  private readonly report: GroupReport = {
    followerSeconds: 0,
    backAndForth: 0,
    stopGo: 0,
    stopGoBlocked: 0,
    jams: 0,
    inHerLane: 0,
    inHerFire: 0,
    lagM: { median: 0, p95: 0 },
    spacingM: { min: 0, p05: 0, median: 0 },
    regroupS: { count: 0, median: 0, max: 0 },
    findings: [],
  };
  private courier: { x: number; z: number } | null = null;
  private fightUntil = -1;
  private regroupFrom = -1;

  private note(kind: GroupFinding['kind'], e: EntitySnapshot, tick: number, lag: number): void {
    if (this.report.findings.filter(f => f.kind === kind).length >= 10) return;
    this.report.findings.push({ kind, id: e.id, tick, x: +e.transform.x.toFixed(1), z: +e.transform.z.toFixed(1), lag: +lag.toFixed(1) });
  }

  /** One 0.1 s sample. */
  sample(world: SimWorld): void {
    const player = world.entities.get(1);
    if (!player) return;
    const p = player.transform,
      tick = world.tick,
      onFoot = !player.hidden && player.riding == null;
    const last = this.courier,
      vx = last ? (p.x - last.x) * 10 : 0,
      vz = last ? (p.z - last.z) * 10 : 0,
      speed = Math.hypot(vx, vz);
    this.courier = { x: p.x, z: p.z };
    const followers: EntitySnapshot[] = [];
    for (const e of world.entities.iterate()) if (isFollower(e)) followers.push(e);
    for (const id of this.tracks.keys()) if (!followers.some(f => f.id === id)) this.tracks.delete(id);
    if (!onFoot || !followers.length || speed > 12) return;
    for (const e of followers) this.follower(e, tick, p, vx, vz, speed);
    if (player.combat?.attacking) {
      const fx = Math.cos(p.yaw),
        fz = -Math.sin(p.yaw);
      for (const e of followers) {
        const ahead = (e.transform.x - p.x) * fx + (e.transform.z - p.z) * fz,
          side = (e.transform.z - p.z) * fx - (e.transform.x - p.x) * fz;
        if (ahead > 0.5 && ahead < 6 && Math.abs(side) < 0.5) this.report.inHerFire++;
      }
    }
    this.fight(world, followers, tick, p);
    if (tick % 30) return;
    for (const a of followers) {
      let near = Infinity;
      for (const b of followers)
        if (b !== a) near = Math.min(near, Math.hypot(a.transform.x - b.transform.x, a.transform.z - b.transform.z));
      if (near < Infinity) this.spacings.push(near);
    }
  }

  private follower(e: EntitySnapshot, tick: number, p: { x: number; z: number }, vx: number, vz: number, speed: number): void {
    const t = e.transform,
      lag = Math.hypot(t.x - p.x, t.z - p.z),
      r = this.report;
    r.followerSeconds += 0.1;
    this.lags.push(lag);
    let tr = this.tracks.get(e.id);
    if (!tr) {
      this.tracks.set(
        e.id,
        (tr = { x: t.x, z: t.z, dx: 0, dz: 0, flips: [], shuffling: false, movingSamples: 0, stopped: false, ax: t.x, az: t.z, at: tick }),
      );
      return;
    }
    const dx = t.x - tr.x,
      dz = t.z - tr.z,
      len = Math.hypot(dx, dz),
      prev = Math.hypot(tr.dx, tr.dz);
    if (len > 0.05 && prev > 0.05 && len < 3 && dx * tr.dx + dz * tr.dz < -0.5 * len * prev) tr.flips.push(tick);
    while (tr.flips.length && tick - tr.flips[0] > 180) tr.flips.shift();
    if (tr.flips.length >= 4) {
      if (!tr.shuffling) {
        tr.shuffling = true;
        r.backAndForth++;
        this.note('backAndForth', e, tick, lag);
      }
    } else if (!tr.flips.length) tr.shuffling = false;
    // Stop-go: walked for 0.3 s, then under 0.2 m/s while she runs on and it is well behind.
    const own = len * 10;
    if (own > 1) {
      tr.movingSamples++;
      tr.stopped = false;
    } else if (own < 0.2) {
      if (tr.movingSamples >= 3 && !tr.stopped && speed > 3 && lag > 3.5) {
        r.stopGo++;
        if (e.locomotion && Math.hypot(e.locomotion.vx, e.locomotion.vz) > 1) r.stopGoBlocked++;
        this.note('stopGo', e, tick, lag);
      }
      tr.stopped = true;
      tr.movingSamples = 0;
    }
    if (lag <= 8 || len >= 3 || speed < 2) {
      tr.ax = t.x;
      tr.az = t.z;
      tr.at = tick;
    } else if (tick - tr.at >= 120) {
      if (Math.hypot(t.x - tr.ax, t.z - tr.az) < 0.3) {
        r.jams++;
        this.note('jam', e, tick, lag);
      }
      tr.ax = t.x;
      tr.az = t.z;
      tr.at = tick;
    }
    if (speed > 2) {
      const ahead = ((t.x - p.x) * vx + (t.z - p.z) * vz) / speed,
        side = ((t.z - p.z) * vx - (t.x - p.x) * vz) / speed;
      if (ahead > 0.3 && ahead < 2 && Math.abs(side) < 0.6) r.inHerLane++;
    }
    tr.x = t.x;
    tr.z = t.z;
    if (len > 0.01) {
      tr.dx = dx;
      tr.dz = dz;
    }
  }

  /** Fight = a chasing or attacking infected within 12 m of her; the regroup clock starts 1 s after the last one. */
  private fight(world: SimWorld, followers: EntitySnapshot[], tick: number, p: { x: number; z: number }): void {
    let fighting = false;
    for (const e of world.systems.infected?.active ?? []) {
      const s = e.infected?.state;
      if (e.health.current > 0 && (s === 'chase' || s === 'attack') && Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 12) {
        fighting = true;
        break;
      }
    }
    if (fighting) {
      this.fightUntil = tick + 60;
      this.regroupFrom = -1;
      return;
    }
    if (this.fightUntil > 0 && tick >= this.fightUntil && this.regroupFrom < 0) {
      this.regroupFrom = tick;
      this.fightUntil = -1;
    }
    if (this.regroupFrom < 0) return;
    const close = followers.filter(f => Math.hypot(f.transform.x - p.x, f.transform.z - p.z) <= 7).length;
    if (close >= followers.length * 0.8) {
      this.regroups.push((tick - this.regroupFrom) / 60);
      this.regroupFrom = -1;
    }
  }

  finish(): GroupReport {
    const r = this.report,
      sort = (list: number[]) => list.sort((a, b) => a - b);
    sort(this.lags);
    sort(this.spacings);
    sort(this.regroups);
    r.followerSeconds = Math.round(r.followerSeconds);
    r.lagM = { median: pick(this.lags, 0.5), p95: pick(this.lags, 0.95) };
    r.spacingM = { min: pick(this.spacings, 0), p05: pick(this.spacings, 0.05), median: pick(this.spacings, 0.5) };
    r.regroupS = { count: this.regroups.length, median: pick(this.regroups, 0.5), max: pick(this.regroups, 0.999) };
    return r;
  }
}
