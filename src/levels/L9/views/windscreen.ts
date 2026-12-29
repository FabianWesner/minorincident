import { Rng } from '../../../core/Rng';
import { bolt, pad, type Brush } from './cabMetal';

const halfSweep = 39;
const restTicks = 385;
const fullSweep = 2 * halfSweep;
const impactTicks = 21;
const damageSites = [
  [154, 432],
  [1283, 291],
  [302, 129],
  [1325, 578],
  [116, 202],
] as const;

/** Fine, branching cracks confined to the edges of the laminated glass.
 * A first contact leaves a chip. Damage stages add more fracture sites. */
function fracture(c: Brush, index: number) {
  const rand = new Rng(index + 1, 'windscreen');
  const [x, y] = damageSites[index];
  c.save();
  c.translate(x, y);
  c.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (2 * Math.PI * (i + rand.next() * 0.72)) / 9;
    const run = 2 + rand.next() * 16;
    c.moveTo(0, 0);
    for (let k = 1; k <= 6; k++) {
      const end = a + 0.22 * (rand.next() - 0.5);
      const u = Math.cos(end) * k * run,
        v = Math.sin(end) * k * run;
      c.lineTo(u, v);
      if (k === 2 || k === 4) {
        c.lineTo(u + run * Math.cos(a + 1.3), v + run * Math.sin(a + 1.3));
        c.moveTo(u, v);
      }
    }
  }
  c.lineWidth = 2.2;
  c.strokeStyle = '#16263890';
  c.stroke();
  c.translate(0, -1);
  c.lineWidth = 1.15;
  c.strokeStyle = '#e7fffccb';
  c.stroke();
  c.restore();
}

/** Spider-web break (heavy damage): radial cracks with concentric rings; it stays off the centre of the view. */
function web(c: Brush, index: number, low: boolean) {
  const rand = new Rng(index + 11, 'windscreen-web');
  const [x, y] = damageSites[index];
  const spokes = low ? 7 : 13,
    reach: number[] = [];
  c.save();
  c.translate(x, y);
  c.beginPath();
  for (let i = 0; i < spokes; i++) {
    const a = (2 * Math.PI * (i + rand.next() * 0.5)) / spokes,
      r = 85 + rand.next() * 95;
    reach.push(a, r);
    c.moveTo(0, 0);
    let u = 0,
      v = 0;
    for (let k = 1; k <= 5; k++) {
      const bend = a + 0.12 * (rand.next() - 0.5);
      u = (Math.cos(bend) * r * k) / 5;
      v = (Math.sin(bend) * r * k) / 5;
      c.lineTo(u, v);
    }
  }
  for (const ring of low ? [0.45] : [0.22, 0.42, 0.66]) {
    for (let i = 0; i < spokes; i++) {
      const a = reach[2 * i]!,
        r = reach[2 * i + 1]! * ring,
        b = reach[(2 * i + 2) % (2 * spokes)]!,
        s = reach[(2 * i + 3) % (2 * spokes)]! * ring * (0.9 + 0.2 * rand.next());
      c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      c.lineTo(Math.cos(b) * s, Math.sin(b) * s);
    }
  }
  c.lineWidth = 2.4;
  c.strokeStyle = '#13213190';
  c.stroke();
  c.translate(0, -1);
  c.lineWidth = 1.1;
  c.strokeStyle = '#effffde0';
  c.stroke();
  // The crushed centre of the impact.
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 26);
  g.addColorStop(0, '#f4fffd90');
  g.addColorStop(1, '#f4fffd00');
  c.fillStyle = g;
  c.fillRect(-26, -26, 52, 52);
  c.restore();
}

/** One body hit on the glass: a splat whose drips run down, fades over a minute and smears under the wipers. */
interface Splat {
  x: number;
  y: number;
  r: number;
  seed: number;
  born: number;
  wipes: number;
}
const splatLifeTicks = 3600,
  dripTicks = 200,
  wipeAfterHits = 3;

/** A wiped splat: thin diluted streaks along the blade's arc around its pivot (left or right wiper). */
function smear(c: Brush, s: Splat, alpha: number, rand: Rng, low: boolean) {
  const px = s.x < 720 ? 158 : 1282,
    py = 738;
  const radius = Math.hypot(s.x - px, s.y - py),
    at = Math.atan2(s.y - py, s.x - px);
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < (low ? 2 : 5); i++) {
    const r = radius + (rand.next() - 0.5) * s.r * 0.9,
      span = 0.08 + rand.next() * 0.16;
    c.globalAlpha = alpha * (0.35 + rand.next() * 0.3);
    c.strokeStyle = i ? '#7a1a1a' : '#5c0d0f';
    c.lineWidth = i ? 2 + rand.next() * 4 : s.r * 0.35;
    c.beginPath();
    c.arc(px, py, r, at - span, at + span * 0.6);
    c.stroke();
  }
  c.restore();
}

function splat(c: Brush, s: Splat, tick: number, low: boolean) {
  const rand = new Rng(s.seed, 'windscreen-blood');
  const age = tick - s.born,
    alpha = Math.max(0, 1 - age / splatLifeTicks) * (s.wipes ? 0.4 : 1);
  if (alpha <= 0) return;
  if (s.wipes) {
    smear(c, s, alpha, rand, low);
    return;
  }
  c.save();
  c.globalAlpha = alpha;
  c.translate(s.x, s.y);
  c.fillStyle = '#5c0a0ccc';
  const blobs = low ? 3 : 7;
  for (let i = 0; i < blobs; i++) {
    const a = rand.next() * 2 * Math.PI,
      d = rand.next() * s.r * 0.45,
      r = s.r * (0.32 + rand.next() * 0.38);
    c.beginPath();
    c.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, 2 * Math.PI);
    c.fill();
  }
  c.fillStyle = '#8a1414b0';
  c.beginPath();
  c.arc(0, 0, s.r * 0.42, 0, 2 * Math.PI);
  c.fill();
  if (!low)
    for (let i = 0; i < 16; i++) {
      // Spatter flung outward from the impact.
      const a = rand.next() * 2 * Math.PI,
        d = s.r * (0.8 + rand.next() * 1.1);
      c.beginPath();
      c.arc(Math.cos(a) * d, Math.sin(a) * d, 1.5 + rand.next() * 4.5, 0, 2 * Math.PI);
      c.fill();
    }
  {
    // Drips run down the glass over the first seconds, slowing as they thin.
    const run = 1 - Math.exp(-age / (dripTicks / 2.5));
    c.strokeStyle = '#6b0d10c8';
    c.lineCap = 'round';
    for (let i = 0; i < (low ? 1 : 4); i++) {
      const x = (rand.next() - 0.5) * s.r * 0.9,
        length = s.r * (0.9 + rand.next() * 1.8) * run;
      c.lineWidth = 2.5 + rand.next() * 3.5;
      c.beginPath();
      c.moveTo(x, s.r * 0.2);
      c.lineTo(x + (rand.next() - 0.5) * 6, s.r * 0.2 + length);
      c.stroke();
    }
  }
  c.restore();
}

function sweep(c: Brush, angle: number) {
  c.save();
  c.translate(158, 738);
  c.rotate(-angle);
  // Rubber blade, arched carrier and the link back to the motor.
  pad(c, '#060e19', 96, -43, 446, 11, 4);
  pad(c, '#607476', 100, -42, 437, 2, 1);
  c.beginPath();
  c.moveTo(176, -33);
  c.lineTo(225, -26);
  c.lineTo(413, -26);
  c.lineTo(462, -33);
  c.moveTo(0, 0);
  c.lineTo(109, 0);
  c.lineTo(261, -25);
  c.lineTo(334, -25);
  c.lineWidth = 10;
  c.strokeStyle = '#0a111c';
  c.stroke();
  c.translate(0, -2);
  c.lineWidth = 2;
  c.strokeStyle = '#64747a';
  c.stroke();
  pad(c, '#1c2a35', 302, -36, 36, 19, 3);
  bolt(c, 319, -27, 4);
  bolt(c, 0, 0, 11);
  c.restore();
}

export class Windscreen {
  private hit = -Infinity;
  private chips = 0;
  private lastTick = -Infinity;
  private previousHealth?: number;
  private repaint = '';
  private parkedAt = -Infinity;
  private start = -Infinity;
  private kickSeq = 0;
  private readonly splats: Splat[] = [];
  private unwiped = 0;
  private wipeAt = Infinity;
  /** Body hits on the glass so far (a fresh run starts clean). */
  get hits(): number {
    return this.splats.length;
  }

  update(
    c: Brush,
    tick: number,
    health: number,
    stage: number,
    drive: boolean,
    reduced: boolean,
    body?: { seq: number; strength: number },
    low = false,
  ) {
    if (tick < this.lastTick || (this.previousHealth !== undefined && health > this.previousHealth)) {
      this.chips = 0;
      this.hit = this.start = -Infinity;
      this.previousHealth = undefined;
      this.repaint = '';
      this.splats.length = this.unwiped = 0;
      this.wipeAt = Infinity;
    }
    if (body && body.seq !== this.kickSeq) {
      // A body struck or run over throws blood up the glass: size by the impact, placed across the screen's upper half.
      this.kickSeq = body.seq;
      const rand = new Rng(body.seq * 7919 + tick, 'windscreen-hit');
      this.splats.push({
        x: 300 + rand.next() * 840,
        y: 150 + rand.next() * 330,
        r: 22 + 46 * Math.min(1.6, body.strength),
        seed: body.seq,
        born: tick,
        wipes: 0,
      });
      if (this.splats.length > 14) this.splats.shift();
      this.unwiped++;
    }
    for (let i = this.splats.length - 1; i >= 0; i--) if (tick - this.splats[i]!.born > splatLifeTicks) this.splats.splice(i, 1);
    const contact = health < (this.previousHealth ?? health);
    this.previousHealth = health;
    this.lastTick = tick;
    if (contact) {
      this.hit = tick;
      this.chips = Math.min(damageSites.length, this.chips + 1);
    }
    this.chips = Math.max(this.chips, Math.min(stage, damageSites.length));
    // The wipers kick in once a few bodies have hit the glass.
    const bloody = this.unwiped >= wipeAfterHits;
    if (tick - this.start >= fullSweep && (contact || bloody || (drive && tick - this.parkedAt > restTicks))) {
      this.start = tick;
      this.parkedAt = tick + fullSweep;
      // The blade crosses the glass at mid-sweep: everything on it by then gets smeared, then cleared by the next pass.
      if (this.splats.length) this.wipeAt = tick + halfSweep;
      this.unwiped = 0;
    }
    if (tick >= this.wipeAt) {
      for (const s of this.splats) if (s.born <= this.wipeAt) s.wipes++;
      this.wipeAt = Infinity;
    }
    for (let i = this.splats.length - 1; i >= 0; i--) if (this.splats[i]!.wipes > 1) this.splats.splice(i, 1);
    const phase = Math.min(1, (tick - this.start) / fullSweep);
    const fade = reduced ? 0 : Math.max(0, 1 - (tick - this.hit) / impactTicks);
    const heavy = Math.min(3, Math.max(0, stage - 1));
    const stamp = [phase, fade, this.chips, heavy, this.splats.length ? Math.floor(tick / 4) : 0, c.canvas.width, c.canvas.height, low].join('/');
    if (this.repaint === stamp) return;
    this.repaint = stamp;
    c.save();
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.scale(c.canvas.width / 1440, c.canvas.height / 900);
    for (let i = 0; i < this.chips; i++) fracture(c, i);
    // Heavy damage turns edge chips into spider webs (stage 2, 3, 4), never across the middle of the view.
    for (let i = 0; i < heavy; i++) web(c, [0, 1, 3][i]!, low);
    for (const s of this.splats) splat(c, s, tick, low);
    if (fade > 0) {
      const [x, y] = damageSites[this.chips - 1];
      const g = c.createRadialGradient(x, y, 0, x, y, 168);
      g.addColorStop(0, '#ffb357c9');
      g.addColorStop(1, '#ff704800');
      c.globalAlpha = fade;
      c.fillStyle = g;
      c.fillRect(x - 168, y - 168, 336, 336);
      c.globalAlpha = 1;
    }
    const angle = 0.66 * (1 - Math.cos(phase * 2 * Math.PI));
    sweep(c, angle);
    c.translate(1440, 0);
    c.scale(-1, 1);
    sweep(c, angle);
    c.restore();
  }
}
