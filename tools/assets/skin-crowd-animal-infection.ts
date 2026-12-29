/** Authored infection cues on the new continuous animal, replayed for every LOD. */
import type { Document } from '@gltf-transform/core';
import { ConeGeometry, Matrix4, Vector3 } from 'three';
import { PNG } from 'pngjs';
export type AnimalLook = { species: string; infected: boolean };
const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Infected lion coat: the batch-24 warm tan, not a green-grey that turns mint
 * under L8's cool key, with low-frequency sick mottling and a pale belly. */
export function infectedLionCoat({ x, y, z }: Vector3): number[] {
  const mottle = Math.sin(x * 23 + 1.3) * Math.sin(y * 19 + 0.4) * Math.sin(z * 17 + 2.1);
  if (y < -0.13) return [186, 150, 118];
  if (z < 0.25 && mottle > 0.3) return [134, 110, 100];
  if (z < 0.25 && mottle < -0.45) return [150, 98, 72];
  return [170, 122, 90];
}
/** Infected lion mane: layered, backward-pointing tufts around the neck axis
 * (rust/brick/mauve like the old mane, lighter tips, near-black gaps), so the
 * envelope reads as shaggy fur with value variation instead of a dark hole. */
export function infectedLionMane({ x, y, z }: Vector3): number[] {
  const rowLength = 0.066,
    around = 15;
  const along = (0.42 - z) / rowLength,
    row = Math.floor(along),
    v = along - row;
  const u0 = (Math.atan2(y - 0.06, x) / (2 * Math.PI) + 0.5) * around + (row % 2) * 0.5,
    cell = Math.floor(u0),
    u = u0 - cell;
  // A tuft is a tapered blade: full width at its root, a point at its tip.
  const halfWidth = 0.5 * (1 - v) ** 0.75 + 0.04;
  if (Math.abs(u - 0.5) > halfWidth) return v > 0.82 ? [78, 46, 46] : [96, 58, 54];
  const h = hash(cell, row);
  const tuft = h < 0.34 ? [204, 112, 70] : h < 0.62 ? [172, 90, 64] : h < 0.84 ? [150, 102, 124] : [218, 142, 82];
  // Root shadow under the previous row, lit tip, darker blade edge.
  const shade = 0.72 + 0.38 * v - 0.3 * (Math.abs(u - 0.5) / halfWidth) ** 2;
  return tuft.map(value => Math.max(0, Math.min(255, Math.round(value * shade))));
}
/** Lion coat, mane, muzzle and (infected) snarling face by body region. */
function lionColour(p: Vector3, infected: boolean | undefined): number[] {
  const { x, y, z } = p;
  let c: number[] = infected ? infectedLionCoat(p) : [199, 147, 69];
  // One connected neck envelope, independent of noisy TRELLIS colour islands.
  const face = z > 0.32 && (x / 0.17) ** 2 + ((y - 0.075) / 0.215) ** 2 < 1;
  if (z > 0.08 && y > -0.16 && !face) c = infected ? infectedLionMane(p) : [79, 47, 28];
  if (z > 0.4 && y < 0.1 && y > -0.1 && Math.abs(x) < 0.115) c = infected ? [218, 200, 164] : [226, 201, 143];
  if (infected && face) {
    // Snarling face: dark sunken sockets, brows angled down to the nose and
    // a wrinkled bridge, so the head is not one flat plate at 120 px.
    const ax = Math.abs(x);
    if (ax > 0.015 && ax < 0.115 && Math.abs(y - (0.158 + (ax - 0.02) * 0.42)) < 0.017) c = [58, 36, 36];
    else if (Math.hypot(ax - 0.065, y - 0.126) < 0.036) c = [88, 54, 50];
    else if (ax < 0.032 && y > 0.045 && y < 0.15)
      c = [0, 1, 2].some(i => Math.abs(y - (0.07 + i * 0.026)) < 0.006) ? [92, 60, 56] : [132, 90, 76];
  }
  if (z > 0.483 && y > 0.055 && y < 0.12 && Math.abs(x) < 0.055) c = [35, 28, 25];
  // The healthy rump/tail root stays dark; on the infected coat it read as a hole from behind.
  else if (z < -0.435 && y > 0.06) c = infected ? [112, 76, 62] : [35, 28, 25];
  return c;
}
export function animalColour(p: Vector3, original: number[], look: AnimalLook): number[] | undefined {
  const { x, y, z } = p,
    { species, infected } = look;
  let c: number[] | undefined;
  if (species === 's224-lion') {
    const dorsal = (x / 0.13) ** 2 + ((y - 0.1) / 0.12) ** 2 + ((z + 0.17) / 0.28) ** 2;
    const flank = ((Math.abs(x) - 0.13) / 0.1) ** 2 + ((y + 0.025) / 0.14) ** 2 + ((z + 0.12) / 0.27) ** 2;
    const wound = Math.min(dorsal, flank);
    if (wound < 1) return wound > 0.77 ? [85, 20, 24] : [211, 42, 44];
    return original;
  }
  if (species === 'lion') c = lionColour(p, infected);
  else if (infected) {
    // Preserve species markings; wash colour toward a sickly, desaturated coat.
    const l = original[0] * 0.3 + original[1] * 0.59 + original[2] * 0.11;
    c = original.map((v, i) => Math.round(v * 0.62 + l * 0.28 + [2, 9, 0][i]));
    if (species === 'flamingo' && original[0] > 100 && original[2] > 80 && original[0] > original[1] * 1.1) c = [170, 145, 151];
  }
  if (!infected) return c;
  if (species === 'zebra') {
    // Zebra is in the production bind frame (+X forward), unlike the wave-2
    // normalized sources. Paint both flanks and the visible dorsal surface.
    const flank = ((x + 0.15) / 0.48) ** 2 + ((y - 1.28) / 0.35) ** 2 + ((Math.abs(z) - 0.3) / 0.19) ** 2;
    const back = ((x + 0.25) / 0.42) ** 2 + ((y - 1.65) / 0.17) ** 2 + (z / 0.25) ** 2;
    const wound = Math.min(flank, back) + 0.08 * Math.sin(x * 30 + y * 23);
    if (wound < 1) {
      c = wound > 0.74 ? [76, 20, 25] : [164, 35, 43];
      if (wound < 0.58 && [0, 1, 2].some(i => Math.abs(x - (-0.34 + i * 0.16) - z * 0.2) < 0.028)) c = [216, 190, 153];
    }
    // Broad blood around the mouth remains visible from the elevated camera.
    if (x > 1.25 && y < 1.92 && y > 1.48) c = [122, 27, 32];
    return c;
  }
  if (species === 'lioness') {
    const flank =
      Math.min(
        ((Math.abs(x) - 0.125) / 0.09) ** 2 + ((y + 0.015) / 0.105) ** 2 + ((z + 0.08) / 0.22) ** 2,
        ((x - 0.025) / 0.105) ** 2 + ((y - 0.155) / 0.075) ** 2 + ((z + 0.12) / 0.18) ** 2,
      ) +
      0.05 * Math.sin(y * 90 + z * 73);
    if (flank < 1) {
      c = flank > 0.74 ? [67, 17, 24] : [221, 48, 49];
      if (flank < 0.48 && [0, 1, 2].some(i => Math.abs(z - (-0.19 + i * 0.062) - x * 0.24) < 0.012)) c = [229, 210, 165];
    }
    // The muzzle faces +Z in the normalized cast; a broad lower-front stain
    // remains readable from the elevated game camera.
    const muzzle = (x / 0.075) ** 2 + ((y - 0.078) / 0.052) ** 2 + ((z - 0.474) / 0.057) ** 2;
    if (muzzle < 1) {
      const blend = Math.min(1, (1 - muzzle) * 4),
        blood = [177, 30, 34];
      c = c!.map((value, i) => Math.round(value * (1 - blend) + blood[i] * blend));
    }
    return c;
  }
  // Broad readable wounds on the actual surface, not random atlas noise.
  let wound =
    species === 'lion'
      ? ((Math.abs(x) - 0.22) / 0.11) ** 2 + ((y - 0.015) / 0.115) ** 2 + ((z + 0.095) / 0.19) ** 2
      : species === 'gorilla'
        ? ((Math.abs(x - 0.01) - 0.2) / 0.14) ** 2 + ((y - 0.08) / 0.16) ** 2 + ((z - 0.1) / 0.19) ** 2
        : species === 'elephant'
          ? ((Math.abs(x) - 0.24) / 0.11) ** 2 + ((y - 0.1) / 0.15) ** 2 + ((z + 0.16) / 0.22) ** 2
          : ((Math.abs(x) - 0.19) / 0.1) ** 2 + ((y + 0.005) / 0.13) ** 2 + ((z + 0.19) / 0.22) ** 2;
  // The isometric lens sees dorsal surfaces. Side-only wounds disappear behind
  // the bird's wings and the elephant's barrel in both front/back game views.
  if (species === 'flamingo')
    wound = Math.min(wound, ((Math.abs(x) - 0.085) / 0.095) ** 2 + ((y - 0.12) / 0.105) ** 2 + ((z + 0.18) / 0.19) ** 2);
  // The lens sees the lion's back from behind: one torn dorsal patch with ribs.
  const dorsal = species === 'lion' ? ((x - 0.04) / 0.1) ** 2 + ((y - 0.1) / 0.07) ** 2 + ((z + 0.16) / 0.13) ** 2 : 9;
  const onBack = dorsal < wound;
  if (onBack) wound = dorsal;
  if (species === 'elephant') wound = Math.min(wound, ((x - 0.1) / 0.125) ** 2 + ((y - 0.3) / 0.1) ** 2 + ((z + 0.08) / 0.19) ** 2);
  if (species === 'gorilla') wound = Math.min(wound, ((x + 0.03) / 0.3) ** 2 + ((y - 0.4) / 0.28) ** 2 + ((z + 0.08) / 0.34) ** 2);
  wound += 0.07 * Math.sin(y * 130 + z * 80);
  if (wound < 1) {
    c = wound > 0.77 ? [75, 22, 28] : species === 'gorilla' ? [225, 65, 58] : [148, 35, 42];
    // Three clean ivory rib strokes within the torn patch; no UV dilation.
    const ribTop = species === 'gorilla' ? 0.4 : species === 'flamingo' ? 0.17 : species === 'elephant' && y > 0.2 ? 0.31 : 0.065;
    const ribs = onBack
      ? [0, 1, 2].some(i => Math.abs(z - (-0.21 + i * 0.05) - x * 0.3) < 0.011)
      : [0, 1, 2].some(i => Math.abs(y - (ribTop - i * 0.052) - (z + 0.1) * 0.15) < 0.011);
    if (wound < 0.58 && ribs) c = [211, 192, 145];
  }
  const slash =
    (species === 'lion' &&
      Math.abs(x) > 0.17 &&
      z > 0.17 &&
      z < 0.33 &&
      [0, 1].some(i => Math.abs(y - (0.15 - i * 0.055 - (z - 0.17) * 0.55)) < 0.014)) ||
    (species === 'elephant' && Math.abs(x) > 0.17 && z > 0.09 && z < 0.24 && Math.abs(y - (0.2 - (Math.abs(x) - 0.17) * 0.7)) < 0.014) ||
    (species === 'flamingo' && z > 0.3 && y > 0.01 && y < 0.15 && Math.abs(x + (y - 0.08) * 0.3) < 0.025);
  if (slash) c = [137, 29, 37];
  // The distal bill is at the forward end of the normalized bird source.
  if (species === 'flamingo' && z > 0.42 && y > 0.2 && y < 0.34 && Math.abs(x) < 0.08) c = [160, 32, 39];
  // Blood at the lower front of the trunk, away from the ivory tusks.
  if (species === 'elephant' && z > 0.36 && y < -0.02 && Math.abs(x) < 0.13) c = [153, 31, 35];
  if (species === 'lion' || species === 'gorilla') {
    const cx = species === 'gorilla' ? 0.06 : 0,
      cy = species === 'gorilla' ? 0.174 : -0.005;
    const rx = species === 'gorilla' ? 0.091 : 0.103,
      ry = species === 'gorilla' ? 0.06 : 0.061;
    const mouth = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
    if (z > (species === 'gorilla' ? 0.36 : 0.39) && mouth < 1.16) c = mouth > 0.83 ? [110, 24, 30] : [26, 9, 14];
  }
  return c;
}

/** Merge dimensional fangs/incisors into the existing skinned primitive/material.
 * Their roots are projected onto this LOD's muzzle, so they cannot float after reduction.
 * An appended colour strip keeps every original UV island intact; no new draw/material. */
export function animalTeeth(document: Document, fit: { scale: number; yaw: number; translation: number[] }, look: AnimalLook) {
  if (!look.infected || !['lion', 'gorilla'].includes(look.species)) return { teeth: 0 };
  const body = document
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'skin_body')!,
    prim = body.getMesh()!.listPrimitives()[0];
  const texture = prim.getMaterial()!.getBaseColorTexture()!,
    original = PNG.sync.read(Buffer.from(texture.getImage()!));
  const tile = 32,
    png = withToothStrip(original, tile),
    tx = original.width,
    ty = 0;
  const transform = new Matrix4()
      .makeRotationY((fit.yaw * Math.PI) / 180)
      .scale(new Vector3(fit.scale, fit.scale, fit.scale))
      .setPosition(new Vector3().fromArray(fit.translation)),
    inverse = transform.clone().invert();
  const p = prim.getAttribute('POSITION')!,
    uv = prim.getAttribute('TEXCOORD_0')!;
  const indices =
    prim.getIndices() ??
    document
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Uint32Array(Array.from({ length: p.getCount() }, (_, i) => i)));
  prim.setIndices(indices);
  for (let i = 0; i < uv.getCount(); i++)
    uv.setElement(i, [(uv.getElement(i, [])[0] * original.width) / png.width, uv.getElement(i, [])[1]]);
  texture.setImage(PNG.sync.write(png));
  const source = Array.from({ length: p.getCount() }, (_, i) => new Vector3().fromArray(p.getElement(i, [])).applyMatrix4(inverse));
  const attrs: Record<string, number[]> = Object.fromEntries(
      prim.listSemantics().map(s => [s, Array.from(prim.getAttribute(s)!.getArray()! as ArrayLike<number>)]),
    ),
    triangles = Array.from(indices.getArray()! as ArrayLike<number>);
  const head = body
    .getSkin()!
    .listJoints()
    .findIndex(n => n.getName() === 'head');
  const cx = look.species === 'gorilla' ? 0.06 : 0,
    cy = look.species === 'gorilla' ? 0.174 : -0.005;
  let count = p.getCount(),
    teeth = 0;
  for (const [x, large] of [
    [-0.066, true],
    [-0.025, false],
    [0.025, false],
    [0.066, true],
  ] as const) {
    const top = cy + 0.043,
      sx = cx + x;
    const surface = source.filter(v => Math.abs(v.x - sx) < 0.035 && Math.abs(v.y - top) < 0.032).sort((a, b) => b.z - a.z)[0];
    if (!surface) throw Error('No muzzle for tooth root');
    const length = large ? 0.079 : 0.03,
      radius = large ? 0.018 : 0.014;
    const geometry = new ConeGeometry(radius, length, 4, 1).toNonIndexed();
    const position = geometry.getAttribute('position'),
      normal = geometry.getAttribute('normal');
    for (let i = 0; i < position.count; i++) {
      const q = new Vector3().fromBufferAttribute(position, i);
      q.x = -q.x;
      q.y = -q.y;
      q.add(new Vector3(sx, top - length / 2, surface.z + 0.012));
      q.applyMatrix4(transform);
      const n = new Vector3().fromBufferAttribute(normal, i);
      n.x = -n.x;
      n.y = -n.y;
      n.transformDirection(transform);
      for (const semantic of prim.listSemantics()) {
        const size = prim.getAttribute(semantic)!.getElementSize();
        attrs[semantic].push(...toothAttribute(semantic, size, q, n, [(tx + tile / 2) / png.width, (ty + tile / 2) / png.height], head));
      }
      triangles.push(count++);
    }
    teeth++;
  }
  const addedTriangles = (count - p.getCount()) / 3;
  for (const semantic of prim.listSemantics()) {
    const a = prim.getAttribute(semantic)!;
    const array = a.getArray()!;
    const Type = array.constructor as { new (values: number[]): typeof array };
    a.setArray(new Type(attrs[semantic]));
  }
  indices.setArray(new Uint32Array(triangles));
  return { teeth, triangles: addedTriangles, reservedTile: [tx, ty, tile] };
}

/** The atlas widened by one ivory `tile`-wide strip on the right for the teeth. */
function withToothStrip(original: PNG, tile: number): PNG {
  const png = new PNG({ width: original.width + tile, height: original.height });
  for (let y = 0; y < original.height; y++) {
    original.data.copy(png.data, y * png.width * 4, y * original.width * 4, (y + 1) * original.width * 4);
    for (let x = original.width; x < png.width; x++) {
      const k = (y * png.width + x) * 4;
      png.data[k] = 239;
      png.data[k + 1] = 225;
      png.data[k + 2] = 185;
      png.data[k + 3] = 255;
    }
  }
  return png;
}

/** One tooth vertex's value for `semantic`: its position/normal, the ivory strip UV, rigid to the head joint. */
function toothAttribute(semantic: string, size: number, q: Vector3, n: Vector3, uv: number[], head: number): number[] {
  return semantic === 'POSITION'
    ? q.toArray()
    : semantic === 'NORMAL'
      ? n.toArray()
      : semantic === 'TEXCOORD_0'
        ? uv
        : semantic === 'JOINTS_0'
          ? [head, 0, 0, 0]
          : semantic === 'WEIGHTS_0'
            ? [1, 0, 0, 0]
            : semantic === '_CROWD_PART'
              ? [head]
              : new Array(size).fill(0);
}
