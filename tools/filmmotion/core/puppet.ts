// A small will for a figure outside the game: goes where it is told, gives way when it is pulled, gets up again, strikes what is
// in front of it. The game replaces this with its own rules; here it drives the page, the films and the endurance test.
import { blows, tools, type ActionName, type Tool } from './actions';
import { paces, type Speed } from './characters';
import type { Figure } from './figure';
import { atMost, clamp, ease, qrot, wrap } from './math';
import { B, N, parentOf } from './skeleton';
import type { Pull } from './body';

export type Ground = { top(x: number, z: number): number };
export class Puppet {
  goal?: { x: number; z: number; run: boolean };
  /** Something to look at while there is no opponent. */
  watch?: number[];
  /** Walk by keys: direction in the world, 0 to 1. */
  stick = [0, 0]; hurry = true;
  rival?: Puppet;
  tool: Tool = tools.none;
  grabbed?: Pull;
  /** Where the hand that pulls is. */
  readonly hand = [0, 0, 0];
  /** Hunts its rival by itself. */
  wild = false;
  private lie = 0;
  private strain = 0;
  private side = 0;
  private wait = 1;
  private landed = true;
  private scares = false;
  /** 1 right after a scare, then fading. */
  private fright = 0;
  /** Seconds it still backs away, having been thrown over. */
  private wary = 0;
  private lent?: [number, number];
  /** A blow wished for from too far away, and the step it goes with. */
  private due?: { name: ActionName; age: number };
  private step?: { x: number; z: number; run: boolean };
  private aiming = false;
  readonly pace: Speed;
  constructor(readonly f: Figure) {
    this.pace = paces(f.sheet, f.s.thigh + f.s.shin + f.s.ankle);
  }
  /** Which body is meant by a ray from the eye: the first capsule it goes through. Returns the body and the point on it. */
  pick(from: number[], dir: number[]) {
    let near = Infinity, found: { body: number; at: number[]; world: number[] } | undefined;
    const { f } = this, { X, Q } = f.body, place = f.skin.place, joint = (n: string) => place[f.s.joints.indexOf(n)];
    const ends = ['torso', 'chest', 'neck', '', 'foreArmL', 'handL', '', 'foreArmR', 'handR', '', 'shinL', 'footL', 'toeL', 'shinR', 'footR', 'toeR'], starts = ['hip', 'torso', 'chest', 'neck', 'armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
    for (let b = 0; b < N; b++) {
      if (!f.body.alive[b]) continue;
      const a = joint(starts[b]), c = ends[b] ? joint(ends[b]) : [0, 1, 2].map(k => 2 * X[b * 3 + k] - a[k]), r = Math.max(0.05, f.s.radius[b] * 1.15);
      for (let k = 0; k <= 4; k++) {
        const p = a.map((v, i) => v + ((c[i] - v) * k) / 4), t = p.reduce((n, v, i) => n + (v - from[i]) * dir[i], 0), gap = Math.hypot(...p.map((v, i) => from[i] + dir[i] * t - v));
        if (t < 0 || gap > r || t - r + gap * 0.6 >= near) continue;
        near = t - r + gap * 0.6;
        const world = from.map((v, i) => v + dir[i] * (t - Math.sqrt(r * r - gap * gap) * 0.7)), q = Q.subarray(b * 4, b * 4 + 4);
        found = { body: b, at: qrot([0, 0, 0], [-q[0], -q[1], -q[2], q[3]], world.map((v, i) => v - X[b * 3 + i])) as number[], world };
      }
    }
    return found;
  }
  grab(body: number, at: number[], to: number[]) {
    const m = this.f.s.total * 9.81;
    // A hand strong enough to lift, at the end of a soft rope: it can never tear.
    this.f.body.pulls = [(this.grabbed = { body, at, to: to.slice(), force: m * (body === B.hip || body < 3 ? 3.2 : 2.4), hz: 2.2 })];
    for (let k = 0; k < 3; k++) this.hand[k] = to[k];
    this.strain = 0;
    this.f.body.wake();
  }
  release() {
    this.grabbed = undefined;
    this.f.body.pulls = [];
  }
  shove(x: number, z: number, speed: number, high = 0.05) {
    const { f } = this, X = f.body.X, l = Math.hypot(x, z) || 1, m = f.s.total * speed;
    f.hit(B.chest, [X[6], X[7] + high, X[8]], [(x / l) * m, 0, (z / l) * m]);
    this.goal = undefined;
    if (f.mode !== 'up') return;
    if (speed > 1.75) f.fall((x / l) * speed * 0.42, (z / l) * speed * 0.42);
    else if (speed > 0.35) { f.intent.vx += (x / l) * speed * 0.9; f.intent.vz += (z / l) * speed * 0.9; this.stunned = 0.35 + 0.25 * speed; }
  }
  stunned = 0;
  shot(body: number, world: number[], dir: number[], speed = 0.6) {
    if (this.f.sheet.unharmed) return;
    const m = this.f.s.total * speed;
    const { f } = this, i = f.intent, up = f.mode === 'up', big = this.f.sheet.heavy, go = (v: number) => up && ((i.vx += dir[0] * v), (i.vz += dir[2] * v));
    if (body === B.head) {
      f.hit(body, world, dir.map(v => v * m * 1.5), 0.75);
      // Through the head: the end for everybody but the heavy ones, who reel.
      if (!big) return f.die(dir[0] * 0.55, dir[2] * 0.55);
      const X = f.body.X;
      if (up) f.hit(B.chest, [X[6], X[7], X[8]], dir.map(v => v * f.s.total * 0.85));
      f.feel.stagger = 1;
      go(1.5);
      this.stunned = 1.4;
      return;
    }
    f.hit(body, world, dir.map(v => v * m), 0.75);
    go(big ? 0.25 : body < 10 ? 0.9 : 0.35);
    this.stunned = Math.max(this.stunned, big ? 0.25 : 0.5);
    if (body >= 10) this.f.intent[body < 13 ? 'hurtL' : 'hurtR'] = 1;
  }
  /** Where it hides, facing that way: behind the nearest thing high enough, else on the spot. */
  private cover?: { goal?: { x: number; z: number; run: boolean }; yaw: number };
  get hiding() { return !!this.cover; }
  /** Runs behind something near, crouches there with its arms over its head and peeks out; a second call ends it, and so does any other order. */
  hide() {
    const { f } = this, i = f.intent, r = this.rival?.f.intent;
    if (this.cover) return void this.leave();
    if (f.mode !== 'up' || f.dead) return;
    let best = 5;
    this.cover = { yaw: i.yaw };
    for (const b of f.world.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), high = b.y + b.hy - f.world.top(i.x, i.z, 0.3);
      if (high < 0.3 * f.s.height || b.y - b.hy > 0.3) continue;
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const off = f.s.radius[B.chest] + f.s.tip + 0.06, u = nx * (b.hx + off), v = nz * (b.hz + off), x = b.x + c * u + s * v, z = b.z - s * u + c * v, l = Math.hypot(x - i.x, z - i.z);
        // The thing has to stand between it and whom it fears, and there must be ground to stand on.
        if (r && (r.x - b.x) * (x - b.x) + (r.z - b.z) * (z - b.z) > 0) continue;
        if (l >= best || Math.abs(f.world.top(x, z, 9) - f.world.top(i.x, i.z, 0.3)) > 0.1) continue;
        best = l;
        this.cover = { goal: { x, z, run: l > 0.8 }, yaw: Math.atan2(b.x - x, b.z - z) };
      }
    }
    this.goal = this.cover.goal;
  }
  private leave() {
    if (this.cover && this.goal === this.cover.goal) this.goal = undefined;
    this.cover = undefined;
    this.f.gait.hiding = false;
  }
  /** The rival, if it may be attacked. */
  private get foe() {
    const r = this.rival?.f;
    return r?.sheet.unharmed ? undefined : r;
  }
  /** Strike the rival if there is one, else the air ahead. */
  strike(name: ActionName) {
    const { f } = this, i = f.intent, blow = blows[name];
    if (f.mode !== 'up') return;
    if (name === 'aim') {
      this.aiming = true;
      this.goal = undefined;
      f.act('aim', 0.28, this.target(6, 0.8), this.tool);
      return;
    }
    this.aiming = false;
    // At somebody who comes to no harm it only strikes the air.
    const r = this.foe, k = this.f.s.at[3][1] / 1.05, b = blow!;
    if (r && r.mode !== 'rise' && !r.dead) i.yaw = Math.atan2(r.intent.x - i.x, r.intent.z - i.z);
    this.due = undefined;
    if (r && b.give && !r.dead) {
      const d = this.gap(r), reach = this.reach(name, r);
      // Out of reach: it walks up first. Too far for that: it strikes the air.
      if (d > reach + 0.12 && d < 6) return void (this.due = { name, age: 0 });
      // Too near, he gives himself room while he winds up.
      this.goal = this.step = Math.abs(d - reach) > 0.02 ? { x: i.x + Math.sin(i.yaw) * (d - reach), z: i.z + Math.cos(i.yaw) * (d - reach), run: true } : undefined;
    }
    // From rest the bat has a long way round to the left side.
    f.act(name, b.hit * (name === 'backhand' && !f.actor.name ? 1.5 : 1) * (this.f.sheet.heavy && name !== 'slam' && name !== 'roar' ? 1.7 : 1), b.give ? this.target(b.ahead * (name === 'slam' ? k / 1.9 : k), b.high, name === 'bite') : undefined, this.tool);
    this.landed = !b.give; this.scares = name === 'roar';
  }
  private gap(r: Figure) {
    return Math.hypot(r.body.X[6] - this.f.intent.x, r.body.X[8] - this.f.intent.z);
  }
  /** From how far this blow meets that rival, middle to middle. */
  private reach(name: ActionName, r: Figure) {
    const { s } = this.f, k = s.at[3][1] / 1.05, b = blows[name]!;
    // Whoever leans into it needs room for two heads, and some are big.
    const heads = name === 'bite' || name === 'slam' || name === 'shove' ? (name === 'bite' ? 0.95 : 0.6) * (Math.max(0, s.radius[3] - 0.15) + Math.max(0, r.s.radius[3] - 0.15)) : 0;
    return Math.max(this.near(r) + 0.02, heads + b.ahead * (name === 'slam' ? k / 1.9 : k) * 0.95 + r.s.radius[2] * 0.6 + k * (name === 'bite' ? 0.06 : name === 'slam' ? 0.16 : name === 'shove' ? 0.1 : 0));
  }
  /** As near as two may stand. */
  private near(r: Figure) {
    // Heads count too: a stooping one is carried well ahead of the feet.
    return Math.max(this.f.s.radius[2] + r.s.radius[2] + 0.2, this.f.s.radius[3] + r.s.radius[3] + 0.12 + 0.35 * (this.f.sheet.hunch + r.sheet.hunch));
  }
  /** Walks up to the rival and strikes when he is within reach. */
  private approach(dt: number) {
    const w = this.due, r = this.rival?.f, i = this.f.intent;
    if (!w) return;
    if (this.f.mode !== 'up' || !r || r.dead || this.grabbed || (w.age += dt) > 6 || Math.hypot(...this.stick) > 0.05 || (this.goal && this.goal !== this.step)) return void (this.due = undefined);
    if (this.stunned > 0) return;
    const d = this.gap(r), reach = this.reach(w.name, r), x = r.body.X[6] - i.x, z = r.body.X[8] - i.z, off = Math.abs(wrap(Math.atan2(x, z) - i.yaw));
    if (d <= reach + 0.12 && off < 0.6) return (this.goal = this.step = undefined), this.strike(w.name);
    this.goal = this.step = { x: i.x + (x / d) * (d - reach + 0.05), z: i.z + (z / d) * (d - reach + 0.05), run: d - reach > 0.9 };
  }
  lower() {
    this.aiming = false;
    this.f.hold?.lower();
    this.f.actor.stop();
  }
  shoot() {
    if (!this.aiming || this.f.mode !== 'up') return;
    this.f.shoot(this.f.sheet.heavy ? 0.4 : undefined);
    const r = this.rival;
    if (r) {
      const X = r.f.body.X, from = this.f.body.X, d = [X[6] - from[6], (X[7] - from[7]) * 0.35, X[8] - from[8]], l = Math.hypot(...d); // the barrel is held out, nearer to the other's height than the chest
      const body = [2, 2, 1, 4, 7, 3, 10, 13][Math.floor(Math.abs(Math.sin(this.f.time * 91.7)) * 8)], o = body * 3;
      r.shot(body, [X[o] - (d[0] / l) * 0.08, X[o + 1], X[o + 2] - (d[2] / l) * 0.08], d.map(v => v / l), body === 3 ? 0.35 : 0.65);
    }
  }
  private target(ahead: number, high: number, bite = false) {
    const { f } = this, i = f.intent, r = this.foe, top = f.s.at[3][1], up = f.world.top(i.x, i.z, 9);
    if (r && bite) {
      // Where neck and shoulder meet; on somebody much taller, the chest.
      const n = r.skin.place[r.s.joints.indexOf('neck')], high = up + top * (0.93 - 0.45 * Math.max(0.04, f.sheet.hunch)), y = Math.min(n[1], high), dx = i.x - n[0], dz = i.z - n[2], l = Math.hypot(dx, dz) || 1, out = (n[1] > high + 0.1 ? r.s.radius[2] * 0.85 : Math.max(r.s.radius[2] * 0.5, r.s.radius[3] * 0.75)) + 0.05 * top + 6 * Math.max(0, r.s.radius[3] - 0.15) * Math.max(0, f.s.radius[3] - 0.15); // two big heads meet before the mouth gets there
      if (l < ahead * 3) return [n[0] + (dx / l) * out, Math.max(y, up + top * (this.f.sheet.heavy ? 0.62 : 0.5)), n[2] + (dz / l) * out];
    }
    if (r) {
      const X = r.body.X, d = Math.hypot(X[6] - i.x, X[8] - i.z), to = Math.min(ahead * 1.15, Math.max(0.3, d - r.s.radius[2] * 0.6));
      if (d < ahead * 1.7) return [i.x + Math.sin(i.yaw) * to, high < 0.2 ? up + high * top : clamp(X[7], up + top * 0.35, up + top * 1.15), i.z + Math.cos(i.yaw) * to];
    }
    return [i.x + Math.sin(i.yaw) * ahead, up + top * high, i.z + Math.cos(i.yaw) * ahead];
  }
  private think(dt: number) {
    const r = this.rival;
    if (!this.wild || !r || !this.foe || this.f.mode !== 'up') return;
    const i = this.f.intent, o = r.f.intent, X = r.f.body.X, d = Math.hypot(X[0] - i.x, X[2] - i.z), arm = (this.f.s.upper + this.f.s.fore) * 0.8 + r.f.s.radius[2] + 0.16;
    this.wait -= dt;
    if (r.f.mode !== 'up' || r.f.dead) return void (this.goal = undefined);
    void o;
    if (d > arm + 0.1) this.goal = { x: X[0] - ((X[0] - i.x) / d) * arm, z: X[2] - ((X[2] - i.z) / d) * arm, run: d > 3.5 };
    else this.goal = undefined;
    if (d < arm * 1.35 && this.wait < 0 && !this.f.actor.name) {
      const own = this.f.sheet.fight;
      this.side++;
      this.strike(own.hunt[(this.side - 1) % own.hunt.length]);
      this.wait = own.wait;
    }
  }
  tick(dt: number) {
    if (!this.f.weapon) this.f.gait.carry = this.tool.stick ? 1 : 0;
    const { f } = this, i = f.intent, p = this.pace, g = this.grabbed;
    // Lent to the mood for as long as it lasts, then the mood is the owner's again.
    if (this.lent && i.scared === this.lent[0]) i.scared = this.lent[1];
    this.lent = undefined;
    if (this.fright > 0) {
      const own = i.scared;
      i.scared = Math.max(own, this.fright);
      this.lent = [i.scared, own];
      if (f.mode === 'up') this.fright = Math.max(0, this.fright - dt * (f.sheet.unharmed ? 0.25 : 0.6));
    }
    if (this.cover) {
      if (f.mode !== 'up' || g || f.actor.name || Math.hypot(this.stick[0], this.stick[1]) > 0.05 || (this.goal && this.goal !== this.cover.goal)) this.leave();
      else { this.fright = Math.max(this.fright, 0.7); f.gait.hiding = !this.goal && Math.hypot(i.vx, i.vz) < 0.1; }
    }
    this.think(dt);
    this.approach(dt);
    if (g) {
      // The rope is short: however wild the hand, the pull stays one a person could give. And the air is thick for what hangs on it.
      const o = g.body * 3, X = f.body.X, V = f.body.V, l = Math.hypot(this.hand[0] - X[o], this.hand[1] - X[o + 1], this.hand[2] - X[o + 2]), k = Math.min(1, (1.1 * f.s.at[0][1]) / (l || 1)), slow = f.mode === 'up' ? 1 : Math.exp(-2.2 * dt);
      for (let c = 0; c < 3; c++) g.to[c] = X[o + c] + (this.hand[c] - X[o + c]) * k;
      for (let c = 0; c < N * 3; c++) V[c] *= slow;
    }
    if (f.mode === 'up') {
      this.stunned = Math.max(0, this.stunned - dt);
      let vx = 0, vz = 0;
      const weak = (1 - 0.45 * i.tired) * (0.45 + 0.55 * clamp(f.strength, 0, 1)) * (1 - 0.35 * Math.max(i.hurtL, i.hurtR)), acting = f.actor.name && f.actor.name !== 'aim' && f.actor.t < f.actor.hitAt ? 0.45 : 1;
      let face: number | undefined;
      if (g) {
        // Pulled: first the limb gives, then the feet follow, then it falls.
        const o = g.body * 3, q = f.body.Q.subarray(g.body * 4, g.body * 4 + 4), a = qrot([0, 0, 0], q, g.at) as number[], X = f.body.X, dx = g.to[0] - X[o] - a[0], dy = g.to[1] - X[o + 1] - a[1], dz = g.to[2] - X[o + 2] - a[2], l = Math.hypot(dx, dz), size = f.s.at[0][1];
        const v = clamp((l - 0.06 * size) * 7, 0, p.run * 0.8);
        if (l > 1e-4) { vx = (dx / l) * v; vz = (dz / l) * v; }
        this.strain = l > 0.75 * size || dy > 0.42 * size || dy < -0.75 * size ? this.strain + dt : Math.max(0, this.strain - dt);
        if (this.strain > 0.12) f.fall(dx * 0.2, dz * 0.2);
        this.goal = undefined;
      } else if (this.stunned <= 0) {
        const s = Math.hypot(this.stick[0], this.stick[1]);
        if (s > 0.05) {
          const v = (this.hurry ? p.run : p.walk) * weak * Math.min(1, s);
          vx = (this.stick[0] / s) * v; vz = (this.stick[1] / s) * v;
          this.goal = undefined;
        } else if (this.goal) {
          const dx = this.goal.x - i.x, dz = this.goal.z - i.z, l = Math.hypot(dx, dz), v = Math.min((this.goal.run ? p.run : p.walk) * weak, Math.sqrt(2 * p.brake * 0.4 * l), l * 9);
          if (l < 0.03) this.goal = undefined;
          else { vx = (dx / l) * v; vz = (dz / l) * v; }
        }
        else if (this.wary > 0) {
          // Two small steps back, eyes to the front.
          this.wary -= dt;
          vx = -Math.sin(i.yaw) * 0.45 * p.walk; vz = -Math.cos(i.yaw) * 0.45 * p.walk;
          face = i.yaw;
        }
        // The step into a blow is part of it.
        if ((this.aiming || f.actor.name) && !(this.step && this.goal === this.step && f.actor.t < f.actor.hitAt)) { vx *= 0.45 * acting + 0.1; vz *= 0.45 * acting + 0.1; }
      }
      const r = this.foe;
      if (this.cover && !this.goal) face = this.cover.yaw;
      if (r && (this.aiming || this.wild) && !g) face = Math.atan2(r.body.X[6] - i.x, r.body.X[8] - i.z);
      const dx = vx - i.vx, dz = vz - i.vz, l = Math.hypot(dx, dz), rate = g ? 12 : this.stunned > 0 ? 3.2 : Math.hypot(vx, vz) > Math.hypot(i.vx, i.vz) ? p.accel : p.brake, most = rate * dt, k = l > most ? most / l : 1;
      i.vx += dx * k; i.vz += dz * k;
      i.x += i.vx * dt; i.z += i.vz * dt;
      this.walls(dt);
      const to = face ?? (Math.hypot(vx, vz) > 0.15 && !g && !f.actor.name ? Math.atan2(vx, vz) : i.yaw);
      i.yaw = wrap(i.yaw + clamp(wrap(to - i.yaw), -p.turn * dt, p.turn * dt));
      if (this.aiming) { f.actor.target = this.target(6, 0.8); if (f.hold) f.hold.target = f.actor.target; }
      if (this.cover) i.look = undefined;
      else if (r && r.mode !== 'rise') i.look = [r.body.X[9], r.body.X[10], r.body.X[11]];
      else i.look = this.watch;
      if (f.strength < 0.1 || (f.astray > 0.42 && f.since > 0.3)) f.fall(0, 0);
      this.lie = 0;
    } else if (f.mode === 'fall') {
      this.aiming = false;
      this.lie = f.resting && !g ? this.lie + dt : f.since > 3 && !g ? this.lie + dt * 0.5 : 0;
      if (!f.dead && this.lie > 0.35 && f.strength >= 0.1 && (!f.legs || this.room())) if (f.legs) f.rise(p.rise * (1 + 0.5 * i.tired)); else f.crawl();
      // It has learnt that it can happen again.
      if (f.sheet.unharmed) { this.fright = 1; this.wary = 0.9; }
    } else if (f.mode === 'crawl') {
      if (g) f.fall(0, 0);
      const s = Math.hypot(this.stick[0], this.stick[1]), r = this.wild ? this.foe : undefined, to = s > 0.05 ? { x: i.x + this.stick[0], z: i.z + this.stick[1] } : r ? { x: r.body.X[0], z: r.body.X[2] } : this.goal;
      const dx = to ? to.x - i.x : 0, dz = to ? to.z - i.z : 0, l = Math.hypot(dx, dz), v = l > (r ? 0.7 : 0.08) && f.since > 0.9 ? 0.55 * (0.4 + 0.6 * Math.min(1, f.strength)) * Math.max(0.5 * ease(0.5, 1.2, l), Math.cos(wrap(Math.atan2(dx, dz) - i.yaw))) : 0;
      // It pulls itself round in a curve, no faster than two arms can.
      if (l > 0.1 && f.since > 0.9) i.yaw = wrap(i.yaw + clamp(wrap(Math.atan2(dx, dz) - i.yaw), -0.8 * dt * f.arms.slack, 0.8 * dt * f.arms.slack));
      const surge = v * (1.18 + 0.16 * f.arms.short + 0.15 * f.arms.heave) * f.arms.slack, k = Math.min(1, 6 * dt);
      i.vx += (Math.sin(i.yaw) * surge - i.vx) * k; i.vz += (Math.cos(i.yaw) * surge - i.vz) * k;
      i.x += i.vx * dt; i.z += i.vz * dt;
      this.walls(dt);
    } else if (g && f.since > 0.15) {
      // Pulled while getting up: down again.
      f.fall(0, 0);
    }
    this.follow();
    f.body.others = this.rival ? [this.rival.f.body] : [];
    f.tick(dt);
    this.contact();
  }
  /** Is there even ground to get up on? If not, it rolls towards the lower side first. */
  private room() {
    const { f } = this, { X, V } = f.body, r = f.gait.leg * 0.6, own = f.world.top(X[0], X[2], X[1]);
    let dx = 0, dz = 0;
    for (let k = 0; k < 8; k++) {
      const sx = Math.sin((k * Math.PI) / 4), sz = Math.cos((k * Math.PI) / 4), d = f.world.top(X[0] + sx * r, X[2] + sz * r) - own;
      if (Math.abs(d) > 0.45 * f.gait.leg) { dx -= sx * Math.sign(d); dz -= sz * Math.sign(d); }
    }
    const l = Math.hypot(dx, dz);
    if (l < 0.1) return true;
    f.body.wake();
    for (let b = 0; b < N; b++) { V[b * 3] += (dx / l) * 1.1; V[b * 3 + 2] += (dz / l) * 1.1; V[b * 3 + 1] += 0.5; }
    this.lie = -0.1;
    return false;
  }
  /** Bodies are kept out of what is too high to step on, and out of each other. */
  private walls(dt: number) {
    // Out of a wall as fast as it ran in, never in one leap: stepping off the side of a stair leaves it deep inside the higher steps.
    const x0 = this.f.intent.x, z0 = this.f.intent.z, most = (0.8 + Math.hypot(this.f.intent.vx, this.f.intent.vz)) * dt;
    const { f } = this, i = f.intent, w = f.world, r = f.s.radius[0] + 0.12, here = w.top(i.x, i.z, f.gait.support + 0.3), high = f.gait.leg * 0.42;
    // The step right ahead counts as ground: the next one is measured from there, or short legs never get onto a stair.
    let own = here;
    for (const b of w.boxes) {
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = i.x - b.x, dz = i.z - b.z, t = b.y + b.hy;
      if (t > own && t <= here + high && Math.abs(dx * c - dz * s) < b.hx + r && Math.abs(dx * s + dz * c) < b.hz + r) own = t;
    }
    for (const b of w.boxes) {
      // Nor is what lies well below the hip: running off an edge, the feet are planned down there while the body is still on top.
      if (b.y + b.hy <= own + high || f.skin.hip[1] > b.y + b.hy + 0.4 * f.gait.leg) continue;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = i.x - b.x, dz = i.z - b.z, u = dx * c - dz * s, v = dx * s + dz * c, a = b.hx + r - Math.abs(u), e = b.hz + r - Math.abs(v);
      if (a <= 0 || e <= 0) continue;
      const pu = a < e ? a * Math.sign(u) : 0, pv = a < e ? 0 : e * Math.sign(v);
      i.x += pu * c + pv * s; i.z += -pu * s + pv * c;
    }
    const out = Math.hypot(i.x - x0, i.z - z0);
    if (out > most) { i.x = x0 + ((i.x - x0) * most) / out; i.z = z0 + ((i.z - z0) * most) / out; }
    const o = this.rival?.f;
    if (o && o.mode === 'up') {
      const dx = i.x - o.intent.x, dz = i.z - o.intent.z, l = Math.hypot(dx, dz) || 1, gap = this.near(o);
      // Whoever stands too close gives way, at a walk and not in a leap.
      const back = Math.min((gap - l) * 0.5, 0.9 * dt);
      if (l < gap) { i.x += (dx / l) * back; i.z += (dz / l) * back; }
    }
  }
  /** Until it lands, a blow goes where the rival is now, not where he was. */
  private follow() {
    const { f } = this, a = f.actor, r = this.foe, blow = a.name && blows[a.name];
    if (this.landed || !blow || !a.target || !r || a.t >= a.hitAt || this.gap(r) > this.reach(a.name as ActionName, r) * 1.35) return;
    const k = f.s.at[3][1] / 1.05, to = this.target(blow.ahead * (a.name === 'slam' ? k / 1.9 : k), blow.high, a.name === 'bite');
    atMost(to.map((v, c) => v - a.target![c]), 0.04).forEach((v, c) => { a.target![c] += v; });
  }
  /** What the blow does to the rival, at the tick it lands. */
  private contact() {
    const { f } = this, a = f.actor, r = this.rival;
    if (this.scares && a.name === 'roar' && a.t >= a.hitAt) {
      // Whoever is roared at flinches and gives ground.
      this.scares = false;
      if (r && r.f.mode === 'up' && !r.f.dead && this.gap(r.f) < 4) {
        const o = r.f.intent, x = o.x - f.intent.x, z = o.z - f.intent.z, l = Math.hypot(x, z) || 1, big = r.f.sheet.heavy ? 0.35 : 1, X = r.f.body.X;
        r.f.hit(B.chest, [X[6], X[7], X[8]], [(x / l) * 0.4 * big * r.f.s.total, 0, (z / l) * 0.4 * big * r.f.s.total]);
        o.vx += (x / l) * 1.3 * big; o.vz += (z / l) * 1.3 * big;
        r.fright = big; r.stunned = Math.max(r.stunned, 0.45);
      }
    }
    if (this.landed || !a.name || a.t < a.hitAt - 1e-6) return;
    this.landed = true;
    const blow = blows[a.name], to = a.target;
    if (!r || r.f.sheet.unharmed || !blow || !to || r.f.mode === 'rise' && r.f.since < 0.3) return;
    const X = r.f.body.X, d = Math.hypot(X[6] - f.intent.x, X[8] - f.intent.z), slam = a.name === 'slam';
    if (d > Math.max(this.reach(a.name, r.f) * 1.2, slam ? blow.ahead * (f.s.at[3][1] / 1.05) * 1.35 : 0) || Math.abs(wrap(Math.atan2(X[6] - f.intent.x, X[8] - f.intent.z) - f.intent.yaw)) > 0.8) return;
    // The nearest part takes it.
    let body = 2, near = 1e9;
    for (let b = 0; b < N; b++) {
      const l = Math.hypot(X[b * 3] - to[0], X[b * 3 + 1] - to[1], X[b * 3 + 2] - to[2]);
      if (l < near && r.f.body.alive[b]) { near = l; body = b; }
    }
    void parentOf;
    const y = f.intent.yaw, side = a.name === 'forehand' ? 0.9 : a.name === 'backhand' ? -0.9 : 0, dx = Math.sin(y) + Math.cos(y) * side, dz = Math.cos(y) - Math.sin(y) * side, speed = blow.give * Math.min(1.6, Math.sqrt(f.s.total / r.f.s.total)) * (0.6 + 0.4 * f.strength);
    if (slam) return void (r.f.mode === 'up' && (r.f.blast([to[0], to[1] - 0.2, to[2]], 3.4), r.f.fall(dx * 1.2, dz * 1.2)));
    r.f.hit(body, to, [dx, 0.1, dz].map(v => v * 0.35 * speed * r.f.s.total), 0.3);
    r.shove(dx, dz, speed * 0.75);
    // The striker feels it too.
    f.hit(B.hand[1], to, [-dx, 0, -dz].map(v => v * f.s.total * 0.02));
  }
}
