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

  update(c: Brush, tick: number, health: number, stage: number, drive: boolean, reduced: boolean) {
    if (tick < this.lastTick || (this.previousHealth !== undefined && health > this.previousHealth)) {
      this.chips = 0;
      this.hit = this.start = -Infinity;
      this.previousHealth = undefined;
      this.repaint = '';
    }
    const contact = health < (this.previousHealth ?? health);
    this.previousHealth = health;
    this.lastTick = tick;
    if (contact) {
      this.hit = tick;
      this.chips = Math.min(damageSites.length, this.chips + 1);
    }
    this.chips = Math.max(this.chips, Math.min(stage, damageSites.length));
    if (tick - this.start >= fullSweep && (contact || (drive && tick - this.parkedAt > restTicks))) {
      this.start = tick;
      this.parkedAt = tick + fullSweep;
    }
    const phase = Math.min(1, (tick - this.start) / fullSweep);
    const fade = reduced ? 0 : Math.max(0, 1 - (tick - this.hit) / impactTicks);
    const stamp = [phase, fade, this.chips, c.canvas.width, c.canvas.height].join('/');
    if (this.repaint === stamp) return;
    this.repaint = stamp;
    c.save();
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    c.scale(c.canvas.width / 1440, c.canvas.height / 900);
    for (let i = 0; i < this.chips; i++) fracture(c, i);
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
