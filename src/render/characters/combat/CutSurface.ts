import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
} from 'three/webgpu';

/** Round the silhouette at both ends while retaining the uneven outer rim.
 * The local Y axis follows the limb. The two sides share a cross section. */
export function woundShape(limit: number) {
  const shape = new BufferGeometry();
  const rim = [0.87, 1.08, 0.94, 1.02, 0.81, 1.05, 0.96, 0.83, 1.04, 0.92];
  const positions = [0.04, 1, -0.07, 0, -1, 0],
    uv = [0.5, 0.5, 0.5, 0.5],
    faces: number[] = [];
  for (let i = 0; i < rim.length; i++) {
    const angle = (i * Math.PI * 2) / rim.length;
    const x = Math.cos(angle),
      z = Math.sin(angle);
    for (const sign of [1, -1]) {
      positions.push(x * rim[i] * 0.85, sign * 0.59 + Math.sin(4 * angle) * 0.11, z * rim[i] * 0.85);
      uv.push(0.5 + x * 0.5, 0.5 + z * 0.5);
    }
    const a = i * 2 + 2,
      b = 2 + 2 * ((i + 1) % rim.length);
    faces.push(0, b, a, 1, a + 1, b + 1, a, b, b + 1, a, b + 1, a + 1);
  }
  shape.setAttribute('position', new Float32BufferAttribute(positions, 3));
  shape.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  shape.setAttribute('cutSurface', new InstancedBufferAttribute(new Float32Array(limit), 1));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

/** One small shared swatch, with a clotted edge, exposed fibres and an off-centre bone.
 * Bake the contours once instead of evaluating them in the fragment shader. */
export function cutTexture() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (2 * i + 1) / size - 1,
        y = (2 * j + 1) / size - 1;
      const a = Math.atan2(y, x);
      const grain = Math.sin(37 * x + 17 * y) * Math.sin(21 * y - 11 * x);
      const r = Math.hypot(x, y) + 0.045 * Math.sin(7 * a) + 0.03 * Math.cos(11 * a) + grain * 0.035;
      const bone = Math.hypot((x + 0.12) * 0.86, y - 0.06) + 0.024 * Math.sin(19 * x + 7 * y) + grain * 0.013;
      const fibre = Math.sin(8 * x + 2 * y + Math.sin(8 * y)) + Math.cos(12 * y - 5 * x) + grain * 0.35;
      const light = (1 - r) * 0.5 + 0.17 * fibre + (x + y) * 0.1;
      const tint = sectionColor(r, bone, fibre, light);
      const k = (j * size + i) * 4;
      pixels[k] = tint >> 16;
      pixels[k + 1] = tint >> 8;
      pixels[k + 2] = tint;
      pixels[k + 3] = 255;
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

function sectionColor(radius: number, bone: number, fibre: number, light: number) {
  if (radius > 0.83) return 0x471321;
  if (radius > 0.72) return 0x711022;
  if (bone < 0.079) return 0xac5240;
  if (bone < 0.19) return 0xf6c29a;
  if (bone < 0.25) return 0x891c26;
  if (fibre > 1.84) return 0xff9880;
  if (light > 0.42) return 0xcf5751;
  if (light > 0.19) return 0xb03239;
  return light > -0.04 ? 0x961325 : 0x5d0e24;
}
