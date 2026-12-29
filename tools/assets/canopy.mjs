// Bake the fixed sun projection once. The shader still animates its
// coordinates and projects the leaves onto surfaces at their world heights.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

/** Sun cookie. Branches fork into small, irregular sprays. Wrapping the paint
 * before blurring makes the projected shadow continuous across tile edges. */
function draw() {
  const size = 768;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  let seed = 13480;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  c.fillStyle = '#fff';
  const leaves = new Path2D();
  const spray = (x, y, angle, n) => {
    const length = n * (7 + random() * 7);
    const a = x + length * Math.cos(angle),
      b = y + length * Math.sin(angle);
    c.strokeStyle = '#fff8';
    c.lineWidth = n * 0.96;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(a, b);
    c.stroke();
    if (n > 1) {
      for (let i = -1; i <= 1; i++) spray(a, b, angle + i * (0.25 + 0.91 * random()), n - 1);
      return;
    }
    for (let j = 0; j < 15; j++) {
      const t = random() * 6.28,
        r = random() * 32;
      const u = a + Math.cos(t) * r,
        v = b + Math.sin(t) * r,
        w = 3 + random() * 5,
        h = 2 + random() * 2;
      if (u < -8 || u > size + 8 || v < -8 || v > size + 8) continue;
      leaves.moveTo(u + w * Math.cos(t), v + w * Math.sin(t));
      leaves.ellipse(u, v, w, h, t, 0, Math.PI * 2);
    }
  };
  // Leave some open sky between the crowns.
  for (let i = 0; i < 10; i++) {
    const x = random() * size,
      y = random() * size;
    const saved = seed;
    for (const dx of [-size, 0, size])
      for (const dy of [-size, 0, size]) {
        if (x + dx < -190 || x + dx > size + 190 || y + dy < -190 || y + dy > size + 190) continue;
        seed = saved;
        for (let j = 0; j < 4; j++) spray(x + dx, y + dy, 1.57 * j + random(), 4);
      }
  }
  c.fill(leaves);
  // Blur with overscan so filtering never produces a vertical or horizontal seam.
  const pad = document.createElement('canvas');
  pad.width = pad.height = size + 32;
  const p = pad.getContext('2d');
  for (const x of [-size, 0, size]) for (const y of [-size, 0, size]) p.drawImage(canvas, x + 16, y + 16);
  c.fillStyle = '#000';
  c.fillRect(0, 0, size, size);
  c.filter = 'blur(2.4px)';
  c.drawImage(pad, -16, -16);
  const pixels = c.getImageData(0, 0, size, size);
  // Only red is used. Store the scalar as an ordinary opaque grayscale
  // image so the texture stays in data space and decodes identically.
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i + 1] = pixels.data[i + 2] = pixels.data[i];
    pixels.data[i + 3] = 255;
  }
  c.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png').split(',')[1];
}

const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal'] });
try {
  const page = await browser.newPage();
  const data = await page.evaluate(draw);
  writeFileSync('public/assets/textures/canopy.png', Buffer.from(data, 'base64'));
} finally {
  await browser.close();
}
