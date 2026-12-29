import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Node, type Texture } from 'three/webgpu';
import { cameraPosition, mix, normalWorld, positionWorld, texture, vec2, vec3 } from 'three/tsl';

const size = 512;
const repeatM = 1.6;
const course = size / 8;
const width = course * 2;

/** One tiling relief map for a whole interior. RG tangent slope, B roughness, A reflectance.
 * Stagger the joints, chip their lips and leave mineral streaks below the bevels. */
export function enamelRelief() {
  const pixels = new Uint8Array(size * size * 4);
  let seed = 193;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const tones = Array.from({ length: 32 }, () => random() * 32 - 16);
  const drips = Array.from({ length: size }, () => random() ** 5);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / course);
    for (let x = 0; x < size; x++) {
      const col = (x + (row % 2) * course) % size;
      const u = col % width,
        v = y % course;
      const dx = Math.min(u, width - u),
        dy = Math.min(v, course - v);
      const grain = random() + random() - 1;
      const edge = Math.min(dx, dy) + grain * 0.28;
      const grout = edge < 1;
      const lip = edge < 3 && !grout ? 70 : 0;
      const fleck = random() < 0.018 ? 50 : 0;
      const shade = tones[row * 4 + Math.floor(col / width)] - drips[x] * (v / course) ** 3 * 30;
      const i = (y * size + x) * 4;
      pixels[i] = 128 + (dx < dy ? (u < width / 2 ? -lip : lip) : 0) + grain * 15;
      pixels[i + 1] = 128 + (dy <= dx ? (v < course / 2 ? -lip : lip) : 0) + (random() - 0.5) * 32;
      pixels[i + 2] = grout ? 245 : Math.min(255, 142 + grain * 54 - shade + fleck);
      pixels[i + 3] = grout ? 65 + grain * 26 : 198 + shade + grain * 20 - fleck;
    }
  }
  const map = new DataTexture(pixels, size, size);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

/** Project in metres across separate batches and LODs. A raking key and the eye's half vector
 * pick out the rounded glaze even in the emergency lighting pass. */
export function wallFinish(map: Texture, lit: Node<'vec3'>, base: Node<'vec3'>) {
  const delta = cameraPosition.sub(positionWorld);
  const near = delta.length().smoothstep(3, 7).oneMinus();
  const wall = normalWorld.y.abs().smoothstep(0.25, 0.7).oneMinus();
  const across = normalWorld.x.abs().greaterThan(normalWorld.z.abs()).select(positionWorld.z, positionWorld.x);
  const sample = texture(map, vec2(across, positionWorld.y).div(repeatM));
  const slope = sample.rg.mul(2).sub(1);
  const n = vec3(slope, 1).normalize();
  const key = vec3(-0.48, 0.78, 0.4);
  const tangent = normalWorld.x.abs().greaterThan(normalWorld.z.abs()).select(delta.z, delta.x);
  const eye = vec3(tangent, delta.y, delta.dot(normalWorld).abs()).normalize();
  const polish = sample.b.oneMinus();
  const glint = n.dot(eye.add(key).normalize()).max(0).pow(polish.mul(32).add(5)).mul(polish);
  const relief = n.dot(key).mul(0.85).add(0.66).mul(sample.a.mul(1.3));
  const bounded = lit.div(lit.r.max(lit.g).max(lit.b).mul(1.7).add(1));
  const finish = bounded
    .add(base.mul(0.14))
    .add(vec3(0.014, 0.022, 0.024))
    .mul(relief)
    .add(glint.mul(0.07));
  return mix(lit, finish, near.mul(wall));
}
