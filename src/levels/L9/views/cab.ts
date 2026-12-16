import type { VehicleState } from '../../../sim/vehicles/types';
import { bolt, disc, metal, pad, surround, type Brush } from './cabMetal';
import { Windscreen } from './windscreen';
import { needleAngle, cardRotation, SpeedNeedle } from './gauges';

const phosphor = '#ffe4a0';
const seaGlass = '#89f3d9';

function print(c: Brush, label: string, x: number, y: number, size: number, color = phosphor) {
  c.font = '700 ' + size + 'px ui-monospace, monospace';
  c.fillStyle = color;
  c.fillText(label, x, y);
}

function dial(c: Brush, x: number, kmh: number, yaw: number, compass: boolean) {
  // The compass card turns under a fixed lubber line; the speedometer needle sweeps a fixed dial.
  c.save();
  c.translate(x, 99);
  disc(c, '#060e18', 0, 1, 71);
  disc(c, metal(c, -68, 65, '#cac3a3', '#586a67', '#283b46', '#607470'), 0, 0, 68);
  disc(c, '#0c1820', 0, 0, 63);
  disc(c, metal(c, -59, 52, '#28423f', '#112932', '#081724'), 0, 0, 59);
  const card = compass ? cardRotation(yaw) : 0;
  const mark = (t: number) => (compass ? Math.PI * (2 * t - 0.5) + card : needleAngle(t * 100));
  for (let i = 0; i <= (compass ? 31 : 40); i++) {
    const t = i / (compass ? 32 : 40);
    c.save();
    c.rotate(mark(t));
    c.fillStyle = compass ? seaGlass : t > 0.8 ? '#ef8763' : phosphor;
    const major = i % 4 === 0;
    c.fillRect(major ? 47 : 52, -1, major ? 10 : 4, major ? 3 : 2);
    c.restore();
  }
  const labels = compass ? ['N', 'E', 'S', 'W'] : ['0', '20', '40', '60', '80', '100'];
  labels.forEach((v, i) => {
    const a = mark(i / (compass ? 4 : 5));
    print(c, v, 37 * Math.cos(a), 37 * Math.sin(a) + 4, compass ? 13 : 11, compass ? (v === 'N' ? '#ff9a73' : seaGlass) : phosphor);
  });
  const a = compass ? -Math.PI / 2 : needleAngle(kmh);
  c.rotate(a);
  c.fillStyle = '#ff7447';
  c.beginPath();
  c.moveTo(-14, -4);
  c.lineTo(51, 0);
  c.lineTo(-14, 4);
  c.fill();
  bolt(c, 0, 0, 7);
  c.restore();
}

function binnacle(c: Brush, speed: number, needle: number, heading: number, drive: string, warning: string, remaining: number) {
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 560, 184);
  c.textAlign = 'center';
  pad(c, '#09111b', 4, 4, 552, 233, 86);
  pad(c, metal(c, 9, 175, '#939984', '#465856', '#243842', '#16202b'), 8, 9, 544, 216, 83);
  pad(c, '#142630', 15, 18, 530, 178, 77);
  pad(c, '#314445', 19, 21, 522, 178, 76);
  dial(c, 100, needle, heading, false);
  dial(c, 460, speed, heading, true);
  pad(c, '#0b171d', 178, 34, 204, 126, 17);
  pad(c, '#385451', 184, 40, 192, 114, 11);
  pad(c, metal(c, 42, 150, '#133530', '#091820'), 186, 42, 188, 110, 9);
  c.shadowBlur = 6;
  c.shadowColor = '#65ebb778';
  print(c, String(speed).padStart(2, '0'), 271, 102, 61, seaGlass);
  c.shadowBlur = 0;
  print(c, drive, 212, 98, 20);
  print(c, 'km/h', 342, 95, 13, seaGlass);
  for (let i = 0; i < 20; i++)
    pad(c, (i + 0.5) / 20 > remaining ? '#244448' : remaining < 0.3 ? '#fe7759' : seaGlass, 202 + i * 8, 111, 6, 9, 1);
  print(c, warning, 280, 141, 14);
  for (const x of [180, 380]) bolt(c, x, 26, 6);
}

function overlay(root: HTMLElement, layer: string) {
  const canvas = document.createElement('canvas');
  canvas.className = layer;
  canvas.hidden = true;
  root.append(canvas);
  return canvas;
}

export class Cab {
  private readonly frame: HTMLCanvasElement;
  private readonly screen: HTMLCanvasElement;
  private readonly panel: HTMLCanvasElement;
  private readonly glass = new Windscreen();
  private last = '';
  private readonly needle = new SpeedNeedle();
  private clock = 0;
  constructor(root: HTMLElement) {
    this.frame = overlay(root, 'apc-frame');
    this.screen = overlay(root, 'apc-frame');
    this.panel = overlay(root, 'apc-gauges');
    this.panel.width = 1120;
    this.panel.height = 368;
  }
  hide() {
    this.frame.hidden = this.screen.hidden = this.panel.hidden = true;
  }
  update(
    car: VehicleState,
    yaw: number,
    tick: number,
    health: number,
    capacity: number,
    reduced: boolean,
    body?: { seq: number; strength: number },
    low = false,
  ) {
    this.frame.hidden = this.screen.hidden = this.panel.hidden = false;
    if (this.frame.width !== innerWidth || this.frame.height !== innerHeight) {
      this.frame.width = this.screen.width = innerWidth;
      this.frame.height = this.screen.height = innerHeight;
      surround(this.frame.getContext('2d')!, innerWidth, innerHeight);
    }
    const speed = Math.round(car.speed * 3.6),
      stage = car.stage ?? 0;
    this.glass.update(this.screen.getContext('2d')!, tick, health, stage, speed > 8, reduced, body, low);
    const drive = car.forwardSpeed < -0.1 ? 'R' : speed < 1 ? 'N' : 'D';
    const remaining = Math.max(0, health / Math.max(1, capacity));
    const signal = car.attached.length
      ? 'HULL  +' + car.attached.length
      : car.braking
        ? 'BRAKE'
        : car.boosting
          ? 'BOOST'
          : stage >= 3
            ? 'CHECK HULL'
            : 'HULL   ' + Math.ceil(remaining * 100) + '%';
    const now = performance.now() / 1000,
      seconds = this.clock ? Math.min(0.1, now - this.clock) : 1;
    this.clock = now;
    const needle = this.needle.step(car.speed * 3.6, seconds, now, reduced ? 0 : 0.35 + Math.min(1, car.speed / 18) * 0.65);
    // Redraw when anything visible moves: 0.2 km/h of needle, 0.5 degrees of card.
    const next = [speed, drive, Math.round(needle * 5), Math.round((yaw * 360) / Math.PI), signal, Math.round(remaining * 20)].join('/');
    if (this.last === next) return;
    this.last = next;
    binnacle(this.panel.getContext('2d')!, speed, needle, yaw, drive, signal, remaining);
  }
}
