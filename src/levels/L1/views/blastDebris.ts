import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, SRGBColorSpace } from 'three/webgpu';

// Build a sunlit cross section of a rolling cloud. The height field only
// needs lighting once. The existing column supplies drift, size, age and
// occlusion, so neither renderer needs an extra pass.
export function billow() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const n = 160;
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const height = new Float32Array(n * n);
  function lobe(x: number, y: number, z: number, radius: number) {
    for (let j = Math.max(0, Math.floor(y - radius)); j <= Math.min(n - 1, y + radius); j++)
      for (let i = Math.max(0, Math.floor(x - radius)); i <= Math.min(n - 1, x + radius); i++) {
        const d = radius * radius - (j - y) ** 2 - (i - x) ** 2;
        if (d <= 0) continue;
        const up = Math.sqrt(d);
        const v = up + z * Math.min(1, up / (radius * 0.52));
        const k = j * n + i;
        const h = Math.max(0, 1 - Math.abs(v - height[k]) / 12);
        height[k] = Math.max(v, height[k]) + h * h * 3;
      }
  }
  lobe(80, 78, 3, 54);
  for (let i = 0; i < 32; i++) {
    const a = i * 2.4;
    const ring = 52 - (i % 6) * 6;
    const r = 17 + Math.cos(i * 5.12) * 5 + (i % 6);
    lobe(80 + Math.cos(a) * ring, 80 + Math.sin(a) * ring, 49 - ring * 0.89, r);
  }
  const pixels = g.createImageData(n, n);
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      const h = height[k];
      if (!h) continue;
      const dx = height[k + 1] - height[k - 1],
        dy = height[k + n] - height[k - n];
      const sun = (dy * 0.85 - dx * 0.51) / Math.hypot(dx, dy, 3.8);
      const rim = clamp((40 - h) / 30);
      const light = clamp(0.39 + 0.28 * sun + 0.51 * (0.5 - j / n) + 0.26 * rim);
      pixels.data[4 * k] = 45 + 155 * light + 53 * light * rim;
      pixels.data[4 * k + 1] = 43 + 133 * light + 36 * light * rim;
      pixels.data[4 * k + 2] = 63 + 118 * light + 12 * light * rim;
      pixels.data[4 * k + 3] = 220 * clamp((h - 4) / 32);
    }
  g.putImageData(pixels, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

// A two-sided chip with a sliver of reflected sky along the broken edge.
// Face normals are along Y so landing it takes only a yaw rotation.
export function chip(glass: boolean, variant: number) {
  const pos: number[] = [],
    rgb: number[] = [];
  const color = new Color();
  const rim = glass ? '#fff6db' : '#9a7465';
  const face = glass ? ['#6bafc5', '#a9dfe8', '#73bdcc'] : ['#423748', '#675662', '#594653'];
  const points = [
    [
      [-0.64, -0.16],
      [0.44, -0.28],
      [0.26, 0.07],
      [-0.09, 0.34],
    ],
    [
      [-0.41, -0.31],
      [0.33, -0.16],
      [0.63, 0.14],
      [-0.36, 0.22],
    ],
    [
      [-0.64, 0.03],
      [0.24, -0.18],
      [0.49, -0.03],
      [0.24, 0.14],
    ],
  ][variant];
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4];
    const colors = [face[variant], i === 0 ? rim : face[(variant + 2) % 3], i === 2 ? rim : face[variant]];
    pos.push(0, 0.081, 0, a[0], 0, a[1], b[0], 0, b[1]);
    for (const c of colors) rgb.push(...color.set(c).toArray());
    pos.push(a[0], 0, a[1], a[0] * 0.89, 0.018, a[1] * 0.89, b[0], 0, b[1]);
    for (let j = 0; j < 3; j++) rgb.push(...color.set(i % 2 ? rim : face[1]).toArray());
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  return g;
}
