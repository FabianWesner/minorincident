import { BackSide, CylinderGeometry, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { Rng } from '../../../core/Rng';
import { paint } from '../../../render/district/signCanvas';

type Sky = CanvasRenderingContext2D;
const circum = 4096;
const height = 512;
const east = circum / 4;
const skyline = 472;
const moonX = east + 124;
function glow(c: Sky, x: number, y: number, r: number, ink: string) {
  const halo = c.createRadialGradient(x, y, 0, x, y, r);
  halo.addColorStop(0, ink);
  halo.addColorStop(1, '#ffb97600');
  c.fillStyle = halo;
  c.fillRect(x - r, y - r, 2 * r, 2 * r);
}
function clouds(c: Sky, rand: Rng) {
  for (let i = 0; i < 76; i++) {
    const x = rand.next() * circum,
      y = 120 + rand.next() * 268,
      width = 48 + rand.next() * 187;
    const body = c.createLinearGradient(0, y - 58, 0, y + 23);
    body.addColorStop(0, '#2c396500');
    body.addColorStop(0.58, '#30365cbb');
    body.addColorStop(0.91, '#4c466a87');
    body.addColorStop(1, '#ff9b6452');
    c.fillStyle = body;
    c.beginPath();
    for (let k = 0; k < 8; k++) {
      const u = x + (k / 7 - 0.5) * width,
        h = 12 + rand.next() * 43;
      c.moveTo(u, y);
      c.bezierCurveTo(u - width * 0.23, y - h, u + width * 0.21, y - h, u + width * 0.15, y - 4);
      c.lineTo(u + width * 0.25, y + 9);
      c.lineTo(u - width * 0.16, y + 11);
    }
    c.fill();
  }
}

function mountains(c: Sky, rand: Rng) {
  for (let j = 0; j < 3; j++) {
    const layer = c.createLinearGradient(0, 370, 0, height);
    layer.addColorStop(0, ['#6d6082', '#334769', '#1c324e'][j]);
    layer.addColorStop(1, '#29395b00');
    c.fillStyle = layer;
    c.beginPath();
    c.moveTo(0, height);
    for (let i = 0; i <= 1024; i++) {
      const a = (i / 1024) * 2 * Math.PI;
      const y = 390 + j * 35 + 15 * Math.cos(9 * a + j) + 10 * Math.sin(22 * a + j) + 7 * Math.cos(38 * a) + rand.next() * 4;
      c.lineTo(i * 4, y);
    }
    c.lineTo(circum, height);
    c.fill();
  }
}
function outskirts(c: Sky, rand: Rng) {
  for (const [centre, span, towers, rise] of [
    [east - 87, 327, 52, 98],
    [east + 308, 149, 14, 46],
    [east + 1030, 421, 47, 63],
    [east + 1882, 206, 23, 86],
    [east + 2580, 417, 41, 71],
  ]) {
    glow(c, centre, skyline - 18, span * 0.81, '#ff9769bf');
    for (let i = 0; i < towers; i++) {
      const w = 8 + rand.next() * 21;
      const x = centre + (rand.next() - 0.5) * span * 2;
      const top = skyline - 14 - (1 - Math.abs(x - centre) / (span * 1.14)) * (18 + rand.next() * rise);
      c.fillStyle = i % 2 ? '#253451' : '#2e3b52';
      c.fillRect(x, top, w, skyline - top);
      // The glass face nearest the rising disc catches its copper rim.
      c.fillStyle = i % 3 ? '#965260' : '#f69a64';
      c.fillRect(x < moonX ? x + w - 2 : x, top, 2, skyline - top);
      c.fillStyle = '#28364b';
      c.fillRect(x + 3, top - 5, w * 0.38, 5);
      if (i % 9 === 0) {
        c.fillRect(x + 5, top - 25, 2, 25);
        glow(c, x + 6, top - 25, 7, '#ff7258df');
        c.fillStyle = '#ffae77';
        c.fillRect(x + 5, top - 26, 2, 2);
      }
      for (let y = top + 5; y < skyline - 3; y += 6)
        for (let u = x + 3; u < x + w - 2; u += 5)
          if (rand.next() < 0.29) {
            c.fillStyle = rand.next() < 0.87 ? '#ffc278aa' : '#d6fbf7bd';
            c.fillRect(u, y, 2, 2);
          }
    }
  }
}

/** The ridge beyond the eastern city stays visible on both fork approaches. */
function ridgeTurbines(c: Sky) {
  const hubs = [
    [-544, 374],
    [-432, 346],
    [-324, 375],
    [346, 357],
    [437, 382],
    [532, 360],
    [656, 346],
  ];
  for (const [offset, y] of hubs) {
    const x = east + offset;
    c.save();
    c.translate(x, y);
    c.fillStyle = '#202e49';
    c.fillRect(-2, 0, 4, skyline - y);
    c.rotate(offset);
    for (let blade = 0; blade < 3; blade++) {
      c.rotate((2 * Math.PI) / 3);
      c.beginPath();
      c.moveTo(-2, 0);
      c.lineTo(-4, -14);
      c.lineTo(1, -51);
      c.lineTo(2, 0);
      c.fill();
    }
    c.restore();
    glow(c, x, y, 13, '#ff4825');
    c.fillStyle = '#ffdbab';
    c.fillRect(x - 2, y - 2, 4, 4);
  }
}

function moonrise(c: Sky) {
  const rand = new Rng(164, 'valley');
  const sky = c.createLinearGradient(0, 0, 0, height);
  for (const [stop, ink] of [
    [0, '#08132f00'],
    [0.16, '#111d42'],
    [0.46, '#14375b'],
    [0.66, '#ac4653'],
    [0.82, '#ffca68'],
    [1, '#97675d00'],
  ] as const)
    sky.addColorStop(stop, ink);
  c.fillStyle = sky;
  c.fillRect(0, 0, circum, height);
  for (let i = 0; i < 1230; i++) {
    c.fillStyle = i % 5 ? '#b8daff88' : '#fff0cddd';
    c.fillRect(rand.next() * circum, 40 + rand.next() * 290, i % 5 ? 1 : 2, 1.3);
  }
  clouds(c, rand);
  const x = moonX,
    y = 353,
    radius = 55;
  glow(c, x, y, radius * 5, '#ff873ee6');
  glow(c, x, y, radius * 2, '#ffd790df');
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  const disc = c.createLinearGradient(x, y - radius, x, y + radius);
  disc.addColorStop(0, '#fffde3');
  disc.addColorStop(1, '#ffa353');
  c.fillStyle = disc;
  c.fill();
  // Thin, wind-sheared cloud catches the light across the lower limb.
  // Fade both ends into the existing sky without moving the skyline.
  for (const [offset, span, depth] of [
    [9, 118, 4],
    [20, 173, 9],
    [32, 99, 3],
  ]) {
    const start = x - span;
    const mist = c.createLinearGradient(start, 0, x + span, 0);
    mist.addColorStop(0, '#ff965500');
    mist.addColorStop(0.55, '#bc4e49a6');
    mist.addColorStop(1, '#ffbc6100');
    c.fillStyle = mist;
    c.beginPath();
    c.moveTo(start, y + offset);
    c.quadraticCurveTo(x, y + offset - depth, x + span, y + offset - 2);
    c.quadraticCurveTo(x, y + offset + depth, start, y + offset);
    c.fill();
  }
  mountains(c, rand);
  outskirts(c, rand);
  ridgeTurbines(c);
  // Chimneys against a bank of smoke above the industrial edge.
  for (const x of [east - 276, east + 179, east + 1073, east + 2290]) {
    const stack = skyline - 88 - rand.next() * 31;
    for (let i = 0; i < 28; i++) {
      const px = x + i * 4.18,
        py = stack - 12 * Math.sqrt(i) + Math.sin(i * 0.42) * 6;
      glow(c, px, py, 12 + i * 1.49, '#22203d48');
    }
    for (const [u, y] of [
      [x, stack],
      [x + 21, stack + 15],
    ]) {
      c.fillStyle = '#24253f';
      c.fillRect(u - 5, y, 10, skyline - y);
      c.fillStyle = '#b4695d';
      c.fillRect(u - 5, y + 5, 10, 4);
      glow(c, u, y, 16, '#ff382bdc');
      c.fillStyle = '#ffc560';
      c.fillRect(u - 2, y - 2, 4, 3);
    }
  }
  valleyGrid(c);
  c.globalCompositeOperation = 'destination-in';
  const base = c.createLinearGradient(0, 426, 0, 474);
  base.addColorStop(0, 'white');
  base.addColorStop(1, '#ffffff00');
  c.fillStyle = base;
  c.fillRect(0, 0, circum, height);
}

export function crossingSky() {
  const map = paint(circum, height, moonrise);
  const radius = 72;
  const mesh = new Mesh(
    new CylinderGeometry(radius, radius, 47, 112, 1, true),
    new MeshBasicNodeMaterial({ map, side: BackSide, fog: false, transparent: true, depthWrite: false }),
  );
  mesh.name = 'Valley after midnight';
  mesh.renderOrder = -10;
  mesh.visible = false;
  return mesh;
}

// A second ridge of smaller transmission lines breaks the city silhouette.
// Equal spans and a final half tower wrap around the cylinder.
function valleyGrid(c: Sky) {
  const rand = new Rng(902, 'utility ridge');
  const pitch = circum / 32;
  c.strokeStyle = '#171d36';
  c.lineWidth = 1.6;
  for (let x = 0; x <= circum; x += pitch) {
    const top = skyline - 52;
    c.beginPath();
    for (const side of [-1, 1]) {
      c.moveTo(x, top);
      c.lineTo(x + side * 10, skyline);
      for (let j = 0; j < 4; j++) {
        c.moveTo(x + side * 2 * j, top + j * 12);
        c.lineTo(x - side * 2 * (j + 1), top + (j + 1) * 12);
      }
    }
    for (const h of [top + 5, top + 14]) {
      c.moveTo(x - 12, h);
      c.lineTo(x + 12, h);
      c.quadraticCurveTo(x + pitch / 2, h + 31, x + pitch - 12, h);
    }
    c.stroke();
    glow(c, x, top, 9, '#ff5424e3');
    c.fillStyle = '#ffcb74';
    c.fillRect(x - 1, top - 2, 2, 2);
  }
  for (let x = 0; x < circum; x += 3) {
    const y = skyline - 13 + 6 * Math.cos((x * Math.PI * 32) / circum) - rand.next() * 10;
    c.fillStyle = '#202339';
    c.fillRect(x, y, 5, height - y);
    if (rand.next() < 0.18) glow(c, x, y, 10, '#ffaa4495');
  }
}
