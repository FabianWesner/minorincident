import { Rng } from '../../../core/Rng';

type Brush = CanvasRenderingContext2D;

/** Gravel run-off beside the bridge ends: the shoulders either side of the road at both banks of the gully. */
export function shoulder(c: Brush) {
  const r = new Rng(528, 'river gravel');
  const w = c.canvas.width,
    h = c.canvas.height;
  const layer = c.createLinearGradient(0, 0, 0, h);
  layer.addColorStop(0, '#444151');
  layer.addColorStop(0.38, '#77685c');
  layer.addColorStop(1, '#595236');
  c.fillStyle = layer;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9600; i++) {
    const x = r.next() * w,
      y = r.next() * h;
    c.fillStyle = ['#a28b768c', '#c798636b', '#301f2988', '#44393d48'][i % 4];
    c.beginPath();
    c.ellipse(x, y, r.next() * 3.73 + 0.68, r.next() * 2.3 + 0.45, r.next() * 3, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 0; i < 62; i++) {
    c.fillStyle = '#2723316b';
    c.fillRect(r.next() * w, r.next() ** 2 * h * 0.71, r.next() * w * 0.18, r.next() * 5);
  }
}
