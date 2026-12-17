import { roundel } from '../../../render/district/fireStationPanels';
import { Rng } from '../../../core/Rng';
type Brush = CanvasRenderingContext2D;

// One canvas per paved area. All marks sit under the district lighting,
// vehicle shadows and the moving cast.
export function paving(c: Brush, truck: boolean) {
  const random = new Rng(232, truck ? 'motor court' : 'grocer');
  const w = c.canvas.width,
    h = c.canvas.height;
  const rect = (ink: string, x: number, y: number, width: number, height: number) => {
    c.fillStyle = ink;
    c.fillRect(x, y, width, height);
  };
  const cell = truck ? 168 : 90;
  const slab = truck ? ['#67626a', '#686570', '#706b71', '#645f67'] : ['#c99373', '#d7a07c', '#c68f70', '#daa785'];
  rect(truck ? '#423e49' : '#94675d', 0, 0, w, h);
  for (let y = -cell / 3; y < h; y += cell)
    for (let x = (-(Math.floor(y / cell) % 2) * cell) / 2 - cell; x < w; x += cell) {
      rect(slab[Math.floor(random.next() * 4)], x + 1, y + 1, cell - 2, cell - 2);
      rect('#ffdda332', x + 1, y + 2, cell - 3, 1.3);
      rect('#fff1df2b', x + 2, y + 2, 1.5, cell - 4);
    }
  if (truck) {
    // Paint the safety shoulders beneath the tyre scuffs. Mirror the
    // chevrons so both banks point into the clear engine lane.
    const shoulder = 68;
    for (const edge of [0, w]) {
      c.save();
      c.translate(edge, 0);
      if (edge) c.scale(-1, 1);
      rect('#392f39ca', 39, 28, shoulder, h);
      c.fillStyle = '#ffb536e0';
      for (let y = 28; y < h; y += 86) {
        c.beginPath();
        c.moveTo(39, y);
        c.lineTo(39 + shoulder, y + 42);
        c.lineTo(39 + shoulder, y + 84);
        c.lineTo(39, y + 42);
        c.fill();
      }
      c.restore();
    }
    // Exit lane. The tyre marks arc out of the bay and straighten into Elm.
    for (const offset of [132, 341, 804, 966]) {
      c.save();
      c.translate(offset, 0);
      for (let j = 0; j < 13; j++) {
        c.strokeStyle = '#3124320d';
        c.lineWidth = 7 + random.next() * 10;
        const x = random.next() * 22;
        c.beginPath();
        c.moveTo(x, 0);
        c.bezierCurveTo(x, 254, x + 202, 397, x + 299, h);
        c.stroke();
      }
      c.restore();
    }
    for (const x of [30, w - 39]) {
      rect('#f2b046', x, 0, 9, h);
      rect('#f9c768', x + 1, 3, 2, h);
      for (let i = 0; i < h; i += 98) rect('#452e37', x + 2, i, 4, 10);
    }
    rect('#382e38', 0, 12, w, 16);
    for (let i = 0; i < w; i += 7) rect('#948478', i, 13, 3, 14);
    c.save();
    // Stamp the same department crest into the centre of the motor court.
    // The local texture axes run across and along the raised apron.
    c.translate(556, 263);
    c.scale(1.34, 1.34);
    c.translate(0, -162);
    c.globalAlpha = 0.93;
    roundel(c, 0);
    c.restore();
  } else {
    citrusTiles(c, w, h);
    for (const x of [0, w - 32]) {
      rect('#edc79e', x, 0, 32, h);
      rect('#945741', x + 4, 0, 5, h);
      rect('#945741', x + 23, 0, 5, h);
    }
    for (let i = 0; i < 82; i++) {
      const x = random.next() * w,
        y = h * Math.pow(random.next(), 2);
      c.save();
      c.translate(x, y);
      c.rotate(random.next() * Math.PI);
      const size = random.next() * 0.65 + 0.43;
      c.scale(size, size);
      rect('#753c395c', -4, -6, 9, 13);
      rect(i % 3 ? '#fff3c9' : '#8caa57', -5, -7, 8, 12);
      if (i % 3) {
        rect('#c66136', -4, -5, 6, 2);
        rect('#677166', -4, -2, 4, 1);
        rect('#977166', -4, 0, 4, 0.7);
      }
      c.restore();
    }
  }
  for (let i = 0; i < w * h * 0.033; i++) {
    rect(i % 2 ? '#1f0f1621' : '#fff7dd2b', random.next() * w, random.next() * h, random.next() * 2.2 + 1, 1.8);
  }
  const shade = c.createLinearGradient(0, 0, 0, 126);
  shade.addColorStop(0, '#2f152f8a');
  shade.addColorStop(1, '#461f4000');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, 126);
}

/** The citrus emblem from the fascia, laid in glazed and terracotta tiles. */
function citrusTiles(c: Brush, w: number, h: number) {
  const teal = '#17545b';
  const glaze = '#ffdb91';
  const step = w / 12;
  c.save();
  c.fillStyle = teal;
  for (const y of [0, h - step]) c.fillRect(0, y, w, step);
  for (const x of [0, w - step]) c.fillRect(x, 0, step, h);
  for (let x = step / 2; x < w; x += step) {
    for (const y of [step / 2, h - step / 2]) {
      c.save();
      c.translate(x, y);
      c.rotate(Math.PI / 4);
      c.fillStyle = glaze;
      c.fillRect(-step / 5, -step / 5, step * 0.4, step * 0.4);
      c.restore();
    }
  }
  if (h > w) {
    const radius = w * 0.235;
    const wedge = Math.PI / 4;
    c.translate(w * 0.63, h * 0.68);
    c.rotate(wedge / 2);
    c.fillStyle = teal;
    c.beginPath();
    for (let i = 0; i < 8; i++) c.lineTo(radius * Math.cos(i * wedge), radius * Math.sin(i * wedge));
    c.fill();
    c.strokeStyle = glaze;
    c.lineWidth = 9;
    c.closePath();
    c.stroke();
    for (let i = 0; i < 8; i++) {
      c.rotate(wedge);
      c.fillStyle = i % 2 ? '#ee7734' : '#f7ad3a';
      c.beginPath();
      c.moveTo(radius * 0.1, 0);
      c.arc(0, 0, radius * 0.76, -0.34, 0.34);
      c.closePath();
      c.fill();
    }
  }
  c.restore();
}

export function grocer(c: Brush) {
  c.fillStyle = '#123e40';
  c.fillRect(0, 0, 1300, 180);
  c.strokeStyle = '#f9cd84';
  c.lineWidth = 5;
  c.strokeRect(9, 9, 1282, 162);
  c.fillStyle = '#fff4c8';
  c.font = '900 113px Georgia';
  c.fillText('GROVE MARKET', 688, 97, 1114);
  c.fillStyle = '#ed6943';
  c.beginPath();
  c.arc(77, 99, 44, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fbbf54';
  c.beginPath();
  c.arc(64, 85, 11, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#accc6b';
  c.beginPath();
  c.ellipse(94, 42, 30, 13, -0.39, 0, Math.PI * 2);
  c.fill();
}

// Worn ochre kerbs, a central pair of wheel paths and the drain at the
// pedestrian edge. Kept low in contrast under the active crowd.
export function loadingPad(c: Brush) {
  const rng = new Rng(119, 'delivery');
  c.fillStyle = '#726768';
  c.fillRect(0, 0, 636, 326);
  for (const x of [38, 176, 327, 479, 614]) {
    c.fillStyle = '#574d53';
    c.fillRect(x, 0, 2, 326);
    c.fillStyle = '#b1907b';
    c.fillRect(x + 2, 0, 1.5, 326);
  }
  for (const y of [41, 229])
    for (let i = 0; i < 18; i++) {
      c.strokeStyle = '#35213408';
      c.lineWidth = 7 + rng.next() * 8;
      c.beginPath();
      c.moveTo(0, y + i);
      c.quadraticCurveTo(393, y - 19 + i, 636, y + 83 + i);
      c.stroke();
    }
  for (const y of [4, 307]) {
    c.fillStyle = '#dc984a';
    c.fillRect(0, y, 636, 12);
    c.fillStyle = '#fed28b';
    c.fillRect(0, y + 3, 636, 2);
  }
  c.fillStyle = '#49444e';
  c.fillRect(12, 281, 610, 15);
  c.fillStyle = '#9f8b79';
  for (let i = 16; i < 622; i += 9) c.fillRect(i, 282, 3, 13);
  for (let i = 0; i < 5000; i++) {
    c.fillStyle = i % 2 ? '#30263c27' : '#ead89a29';
    c.fillRect(636 * rng.next(), 326 * rng.next(), rng.next() * 3, 2);
  }
}

export function dutyBoard(c: Brush) {
  c.fillStyle = '#5e262a';
  c.fillRect(0, 0, 600, 520);
  c.fillStyle = '#183f49';
  c.fillRect(25, 25, 550, 470);
  c.strokeStyle = '#d8944a';
  c.lineWidth = 6;
  c.strokeRect(21, 21, 558, 478);
  for (let i = 0; i < 20; i++)
    for (let j = 0; j < 17; j++) {
      c.fillStyle = '#102939';
      c.beginPath();
      c.arc(50 + i * 26, 52 + j * 26, 4, 0, Math.PI * 2);
      c.fill();
    }
  c.fillStyle = '#b93c32';
  c.fillRect(49, 60, 208, 369);
  c.fillStyle = '#e99a46';
  c.fillRect(49, 383, 208, 21);
  c.fillStyle = '#ffe3a3';
  c.font = '900 57px Arial';
  c.fillText('UNIT', 154, 123, 181);
  c.font = '900 151px Arial';
  c.fillText('03', 153, 261, 175);
  c.fillStyle = '#ffdda5';
  for (const x of [18, 582])
    for (const y of [18, 502]) {
      c.beginPath();
      c.arc(x, y, 7, 0, Math.PI * 2);
      c.fill();
    }
}
