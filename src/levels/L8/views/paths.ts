import { BufferGeometry, Float32BufferAttribute, RepeatWrapping } from 'three';
import type { DistrictLayout } from '../../../content/districts/types';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import { box, paint, sea, honey } from '../../../render/district/signCanvas';
import { paw } from './trail';
import { Sculpt } from '../../../render/props/Sculpt';

type Brush = CanvasRenderingContext2D;
type Bounds = [number, number, number, number];
const slabs = ['#b49072', '#b6835f', '#c39b77', '#c5a080', '#c2936d', '#bb9e86'];
const pathTop = 0.125;
const lawnSpan = 24;
const tileSpan = 8;
const atlas = 1024;

export function tiled(size: number, draw: (c: Brush) => void) {
  const texture = paint(size, size, c => {
    c.scale(size / atlas, size / atlas);
    draw(c);
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

function grit(c: Brush, r: Rng, count: number) {
  for (let i = 0; i < count; i++) {
    c.fillStyle = i % 2 ? '#fdf2d126' : '#25182338';
    c.fillRect(r.next() * atlas, r.next() * atlas, r.next() * 5, 1 + r.next() * 3);
  }
}

/** Laid brick in a running herringbone bond. Each two-brick elbow
 * advances along the diagonal. The repeat is exactly eight metres. */
export function marketBrick(c: Brush) {
  const r = new Rng(812, 'clay');
  c.fillStyle = '#59454a';
  c.fillRect(0, 0, atlas, atlas);
  const unit = 32;
  for (let j = -1; j < 33; j++)
    for (let i = -1; i < 33; i++) {
      const turn = (i - j + 80) % 4;
      if (turn === 1 || turn === 2) continue;
      const x = i * unit,
        y = j * unit,
        w = turn ? unit : unit * 2,
        h = turn ? unit * 2 : unit;
      box(c, x, y, w - 1, h - 1, slabs[Math.floor(r.next() * slabs.length)], 3);
      box(c, x + 2, y + 1, w - 5, 1.8, '#ffecbb8c');
      box(c, x + 1, y + h - 4, w - 2, 2.4, '#421e2265');
    }
  grit(c, r, 18000);
  // A set of animal prints wanders over the herringbone. Each print
  // has an inset grout shadow and a glazed centre.
  for (const [x, y, angle] of [
    [228, 187, 0.1],
    [391, 318, -0.37],
    [514, 585, -0.65],
    [738, 628, -0.54],
    [845, 877, -0.17],
  ]) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    paw(c, 0, 3, 54, sea);
    paw(c, 0, 0, 41, honey);
    paw(c, 0, 0, 33, sea);
    c.restore();
  }
}

export function verge(c: Brush) {
  const r = new Rng(20, 'understory');
  box(c, 0, 0, atlas, atlas, '#65783f');
  for (let i = 0; i < 600; i++) {
    const x = r.next() * atlas,
      y = r.next() * atlas,
      a = 32 + r.next() * 132;
    const g = c.createRadialGradient(x, y, 0, x, y, a);
    g.addColorStop(0, ['#192f396b', '#a8b23e65', '#bd853942'][i % 3]);
    g.addColorStop(1, '#47673100');
    c.fillStyle = g;
    c.fillRect(x - a, y - a, 2 * a, 2 * a);
  }
  for (let i = 0; i < 8000; i++) {
    const x = r.next() * atlas,
      y = r.next() * atlas;
    c.fillStyle = i % 2 ? '#bdd74a62' : '#192e3066';
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 2, y - 8);
    c.lineTo(x + 3, y);
    c.fill();
  }
  grit(c, r, 12000);
}

export function road(c: Brush) {
  const r = new Rng(28, 'bitumen');
  box(c, 0, 0, atlas, atlas, '#575059');
  grit(c, r, 31000);
  c.fillStyle = '#201c2b50';
  for (let i = 0; i < 420; i++) {
    const x = r.next() * atlas,
      y = r.next() * atlas;
    c.fillRect(x, y, 5 + r.next() * 89, 0.6 + r.next() * 2);
  }
  box(c, 47, 63, 105, 107, '#292a36', 9);
  for (let k = 0; k < 8; k++) box(c, 51 + 12 * k, 71, 5, 92, '#7b7070');
}

export function turf(size: number) {
  const tile = tiled(size, verge);
  tile.repeat.set(300 / lawnSpan, 240 / lawnSpan);
  return tile;
}

const ring: Bounds[] = [
  [-125, -95, 125, -88.4],
  [-125, 88.4, 125, 95],
  [-125, -95, -118.4, 95],
  [118.4, -95, 125, 95],
  [96, 77, 147, 83],
  [96, 74, 100, 78],
];

/** Union adjacent support rectangles to avoid double-painted seams.
 * The paving and both sides of each lowered kerb use the same cuts. */
function lattice(plots: Bounds[], y: number, span: number, edging?: Sculpt) {
  const corners = (k: number) => [...new Set(plots.flatMap(b => [b[k], b[k + 2]]))].sort((a, b) => a - b);
  const xs = corners(0),
    zs = corners(1);
  const occupied = xs
    .slice(1)
    .map((x, i) => zs.slice(1).map((z, j) => plots.some(([w, n, e, s]) => xs[i] >= w && x <= e && zs[j] >= n && z <= s)));
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (const [i, column] of occupied.entries())
    for (const [j, inside] of column.entries()) {
      if (!inside) continue;
      const x = xs[i],
        u = xs[i + 1],
        z = zs[j],
        v = zs[j + 1];
      const n = pos.length / 3;
      for (const [a, b] of [
        [x, z],
        [x, v],
        [u, v],
        [u, z],
      ]) {
        pos.push(a, y, b);
        uv.push(a / span, -b / span);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  if (edging) {
    for (const k of [-1, 1]) {
      for (let i = 0; i < occupied.length; i++)
        kerbRuns(edging, xs[k < 0 ? i : i + 1], zs, true, k, j => occupied[i][j] && !occupied[i + k]?.[j]);
      for (let j = 0; j < zs.length - 1; j++)
        kerbRuns(edging, zs[k < 0 ? j : j + 1], xs, false, k, i => occupied[i][j] && !occupied[i][j + k]);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A grid cut inside a continuous border needs no extra faces or end caps. */
function kerbRuns(s: Sculpt, edge: number, cuts: number[], vertical: boolean, side: number, exposed: (i: number) => boolean) {
  let start = 0;
  while (start < cuts.length - 1) {
    if (!exposed(start)) {
      start++;
      continue;
    }
    let end = start + 1;
    while (end < cuts.length - 1 && exposed(end)) end++;
    kerb(s, edge, cuts[start], cuts[end] - cuts[start], vertical, side);
    start = end;
  }
}

function kerb(s: Sculpt, edge: number, a: number, length: number, vertical: boolean, k: number) {
  if (length < 0.012) return;
  const mid = a + length / 2;
  for (const [d, w, y, h, color] of [
    [0, 0.22, 0.07, 0.149, palette.khakiLight],
    [-0.19, 0.166, 0.126, 0.024, palette.backpackTealDark],
    [-0.31, 0.067, 0.126, 0.02, palette.mustardLight],
  ] as const) {
    const at = edge + k * d;
    s.box(color, vertical ? [at, y, mid] : [mid, y, at], vertical ? [w, h, length] : [length, h, w]);
  }
}

export function publicWalks(surfaces: DistrictLayout['surfaces']) {
  const paths: Bounds[] = [];
  for (const surface of surfaces) {
    if (surface.surface !== 'tile' || surface.height !== 0.12) continue;
    const xs = surface.polygon.map(p => p[0]),
      zs = surface.polygon.map(p => p[1]);
    paths.push([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]);
  }
  const trim = new Sculpt();
  const paving = lattice(paths, pathTop, tileSpan, trim);
  const street = lattice(ring, 0.109, tileSpan);
  for (const k of [-1, 1]) {
    for (let i = -88; i <= 88; i += 7.5) trim.box(palette.khakiLight, [121.7 * k, 0.112, i], [0.135, 0.006, 3.54]);
    for (let i = -116; i < 117; i += 7.5) trim.box(palette.khakiLight, [i, 0.112, 91.7 * k], [3.54, 0.006, 0.135]);
  }
  for (let x = 103; x < 146; x += 6) trim.box(palette.schoolBusYellow, [x, 0.113, 80], [2.931, 0.006, 0.14]);
  return { trim, paving, street };
}
