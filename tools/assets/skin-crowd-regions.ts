/** Crowd texture regions (crowd-texture-quality): per-texel classes in the atlas alpha plus build-time flattening.
 * Hair, skin, shirt and trousers are found per body part from the TRELLIS paint, cleaned of mottling, and their mean
 * luminance is moved to the shader's reference so a per-person tint (src/render/characters/crowdRegions.ts) can
 * replace the hue while keeping the paint's own shading. Uniforms keep their garment colours; exposed skin takes
 * the same per-person tone as the face. Usage: node --import tsx tools/assets/skin-crowd-regions.ts <raw.glb> <out-prefix> [--garments] */
import type { Document } from '@gltf-transform/core';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { Box3, Matrix4, Vector3 } from 'three';
import { crowdRegion, crowdRegionLuminance } from '../../src/render/characters/crowdRegionData';

type Lab = [number, number, number];
const toLinear = (c: number) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (c: number) => Math.round(255 * Math.max(0, Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => toLinear(i));
function lab(r: number, g: number, b: number): Lab {
  const R = LINEAR[r],
    G = LINEAR[g],
    B = LINEAR[b];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047),
    y = f(0.2126 * R + 0.7152 * G + 0.0722 * B),
    z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const dE = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luminance = (r: number, g: number, b: number) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];

const GROUP: Record<string, 'head' | 'upper' | 'lower' | 'hand' | 'foot'> = {
  head: 'head',
  torso: 'upper',
  armL: 'upper',
  armR: 'upper',
  foreArmL: 'upper',
  foreArmR: 'upper',
  hip: 'lower',
  legL: 'lower',
  legR: 'lower',
  shinL: 'lower',
  shinR: 'lower',
  handL: 'hand',
  handR: 'hand',
  footL: 'foot',
  footR: 'foot',
  root: 'upper',
};

export interface RegionReport {
  width: number;
  height: number;
  garments: boolean;
  shares: Record<string, number>;
  absorbed: number;
  colours: Record<string, number[]>;
}
export type AuthoredCrowdPalette = Partial<Record<'skin' | 'hair' | 'shirt' | 'trousers', [number, number, number][]>>;

/** Classify and flatten the body atlas of a raw crowd figure in place (PNG source atlas expected). */
export function classifyCrowdAtlas(
  doc: Document,
  garments: boolean,
  coveredUniform = false,
  authoredSkin?: true | string,
  coveredLegs = false,
  authoredPalette?: AuthoredCrowdPalette,
): RegionReport | undefined {
  const body = doc
      .getRoot()
      .listNodes()
      .find(n => n.getName() === 'skin_body'),
    prim = body?.getMesh()?.listPrimitives()[0];
  const map = prim?.getMaterial()?.getBaseColorTexture();
  if (!prim || !map || map.getMimeType() !== 'image/png') return undefined;
  const joints = body!
    .getSkin()!
    .listJoints()
    .map(j => j.getName());
  const uv = prim.getAttribute('TEXCOORD_0')!,
    part = prim.getAttribute('_CROWD_PART')!,
    region = prim.getAttribute('_CROWD_REGION'),
    indices = prim.getIndices();
  const count = indices?.getCount() ?? uv.getCount(),
    vertex = (t: number) => (indices ? indices.getScalar(t) : t);
  const png = decodePng(map.getImage()!),
    { width: w, height: h, data } = png;
  // pngjs returns a Buffer: slice() aliases the pixels, so gutter painting
  // would also overwrite the supposedly protected prop/decal source.
  const originalRgb = authoredSkin ? Buffer.from(data) : undefined;
  // 0 none, 1 head, 2 upper, 3 lower, 4 hand, 5 foot; skinTri marks triangles whose corners were all tagged as skin paint.
  const groups = ['none', 'head', 'upper', 'lower', 'hand', 'foot'] as const;
  const owner = new Uint8Array(w * h),
    skinSeed = new Uint8Array(w * h),
    limb = new Uint8Array(w * h);
  // Face band: below the brows and in front of the eyes, painted frames, pupils and beards are never hair.
  const eyes = doc
    .getRoot()
    .listNodes()
    .find(n => n.getName() === 'skin_eyes')
    ?.getMesh()
    ?.listPrimitives()[0]
    ?.getAttribute('POSITION');
  const position = prim.getAttribute('POSITION')!,
    eye = [0, 0, 0];
  if (eyes) {
    for (let i = 0; i < eyes.getCount(); i++) {
      const q = eyes.getElement(i, []);
      for (let c = 0; c < 3; c++) eye[c] += q[c] / eyes.getCount();
    }
  }
  const face = new Uint8Array(w * h),
    skinEligible = new Uint8Array(w * h);
  const wrists = body!
    .getSkin()!
    .listJoints()
    .filter(j => /^hand[LR]$/.test(j.getName()))
    .map(j => j.getWorldMatrix().slice(12, 15));
  const p: number[][] = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  for (let t = 0; t < count; t += 3) {
    const v = [vertex(t), vertex(t + 1), vertex(t + 2)];
    const names = v.map(i => joints[part.getScalar(i)] ?? 'torso');
    const name = names[0] === names[1] || names[0] === names[2] ? names[0] : names[1];
    const g = groups.indexOf(GROUP[name] ?? 'upper') as number,
      skin = !!region && v.every(i => Math.abs(region.getScalar(i) - 1) < 0.01);
    // Uniform upper arms carry warm gold shoulder patches, not exposed skin.
    const centre = v.map(i => position.getElement(i, [])).reduce((a, q) => a.map((n, c) => n + q[c] / 3), [0, 0, 0]);
    // The soldier's tan camouflage is close to peach skin in Lab. Its sleeves
    // and trousers are closed; only the narrow wrist gaps can expose limb skin.
    const exposedLimb = coveredUniform
      ? g === 4 || wrists.some(wrist => Math.hypot(...centre.map((n, c) => n - wrist[c])) < 0.065)
      : (/^(foreArm|hand|leg|shin)[LR]$/.test(name) && !(coveredLegs && /^(leg|shin)[LR]$/.test(name))) ||
        (garments && /^arm[LR]$/.test(name));
    const inFace = !!eyes && g === 1 && centre[1] < eye[1] + 0.1 && centre[0] > eye[0] - 0.12;
    const eligible = exposedLimb || (!!eyes && g === 1 && centre[1] < eye[1] + 0.075);
    for (let k = 0; k < 3; k++) {
      p[k][0] = uv.getElement(v[k], [])[0] * w - 0.5;
      p[k][1] = uv.getElement(v[k], [])[1] * h - 0.5;
    }
    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0]))),
      x1 = Math.min(w - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1]))),
      y1 = Math.min(h - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        // Conservative coverage (half-texel slack), so the bilinear footprint of every island edge is classified.
        const e = [0, 1, 2].map(k => {
          const a = p[k],
            b = p[(k + 1) % 3];
          return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
        });
        const lengths = [0, 1, 2].map(k => Math.hypot(p[(k + 1) % 3][0] - p[k][0], p[(k + 1) % 3][1] - p[k][1]) / Math.abs(area));
        if (e.every((s, k) => s >= -0.75 * lengths[k])) {
          owner[y * w + x] = g;
          if (skin) skinSeed[y * w + x] = 1;
          if (inFace) face[y * w + x] = 1;
          limb[y * w + x] = Number(exposedLimb);
          skinEligible[y * w + x] = Number(eligible);
        }
      }
  }
  const labs = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++)
    if (owner[i]) {
      const c = lab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
      labs.set(c, i * 3);
    }
  const at = (i: number): Lab => [labs[i * 3], labs[i * 3 + 1], labs[i * 3 + 2]];
  // Dominant colour of a texel set: the fullest 6-unit Lab bin, refined to the mean of everything within 12 units.
  const dominant = (pick: (i: number) => boolean): { colour: Lab; share: number } | undefined => {
    const bins = new Map<number, number>();
    let total = 0;
    for (let i = 0; i < w * h; i++)
      if (owner[i] && pick(i)) {
        total++;
        const key = Math.floor(labs[i * 3] / 6) * 1e6 + Math.floor(labs[i * 3 + 1] / 6 + 50) * 1e3 + Math.floor(labs[i * 3 + 2] / 6 + 50);
        bins.set(key, (bins.get(key) ?? 0) + 1);
      }
    if (total < 64) return undefined;
    // Neighbouring bins vote together; a soft gradient otherwise splits its mass.
    let best = -1,
      bestKey = 0;
    for (const key of bins.keys()) {
      const L = Math.floor(key / 1e6),
        A = Math.floor(key / 1e3) % 1e3,
        B = key % 1e3;
      let votes = 0;
      for (let dl = -1; dl <= 1; dl++)
        for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) votes += bins.get((L + dl) * 1e6 + (A + da) * 1e3 + B + db) ?? 0;
      if (votes > best) {
        best = votes;
        bestKey = key;
      }
    }
    let colour: Lab = [
      (Math.floor(bestKey / 1e6) + 0.5) * 6,
      ((Math.floor(bestKey / 1e3) % 1e3) - 50 + 0.5) * 6,
      ((bestKey % 1e3) - 50 + 0.5) * 6,
    ];
    for (let pass = 0; pass < 3; pass++) {
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < w * h; i++)
        if (owner[i] && pick(i) && dE(at(i), colour) < 12) {
          sum[0] += labs[i * 3];
          sum[1] += labs[i * 3 + 1];
          sum[2] += labs[i * 3 + 2];
          n++;
        }
      if (!n) break;
      colour = [sum[0] / n, sum[1] / n, sum[2] / n];
    }
    let near = 0;
    for (let i = 0; i < w * h; i++) if (owner[i] && pick(i) && dE(at(i), colour) < 16) near++;
    return { colour, share: near / total };
  };
  const cls = new Uint8Array(w * h).fill(crowdRegion.authored);
  // Reconstruction can paint bare arms yellow while the face is peach. The face
  // owns the reference; area-majority voting must not give the arms another hue.
  const skin =
    dominant(i => face[i] === 1 && skinSeed[i] === 1) ??
    dominant(i => owner[i] === 1 && skinSeed[i] === 1) ??
    dominant(i => skinSeed[i] === 1) ??
    dominant(i => owner[i] === 4);
  const colours: Record<string, Lab> = {};
  if (skin) {
    colours.skin = skin.colour;
    for (let i = 0; i < w * h; i++)
      if (owner[i]) {
        const r = data[i * 4],
          g = data[i * 4 + 1],
          b = data[i * 4 + 2];
        // Only warm, bright exposed-limb paint may bridge the hue mismatch. Navy
        // gloves, white sleeves, dark watches and gold hardware remain authored.
        const uniformHead = coveredUniform && owner[i] === 1 && skinEligible[i];
        const bare =
          (limb[i] || face[i] || uniformHead) &&
          r > g &&
          g > r * 0.5 &&
          g < r * 0.96 &&
          b > r * 0.35 &&
          b < r * 0.95 &&
          labs[i * 3] > skin.colour[0] - (uniformHead ? 35 : 20) &&
          dE(at(i), skin.colour) < (uniformHead ? 42 : 32);
        if (
          bare ||
          ((face[i] || (owner[i] === 1 && skinSeed[i]) || limb[i]) && dE(at(i), skin.colour) < (owner[i] === 1 || owner[i] === 4 ? 14 : 10))
        )
          cls[i] = crowdRegion.skin;
      }
  }
  if (garments) {
    const free = (i: number) => cls[i] === crowdRegion.authored;
    const assign = (name: string, value: number, where: (i: number) => boolean, tolerance: number, minShare: number) => {
      const found = dominant(i => where(i) && free(i));
      if (!found || found.share < minShare) return undefined;
      colours[name] = found.colour;
      for (let i = 0; i < w * h; i++) if (owner[i] && where(i) && free(i) && dE(at(i), found.colour) < tolerance) cls[i] = value;
      return found.colour;
    };
    // Painted frames, brows and pupils are darker than the hair mass and stay authored.
    const hair = dominant(i => owner[i] === 1 && free(i));
    if (hair && hair.share >= 0.3)
      assign('hair', crowdRegion.hair, i => owner[i] === 1 && !face[i] && labs[i * 3] > hair.colour[0] - 9, 15, 0.3);
    const shirt = assign('shirt', crowdRegion.shirt, i => owner[i] === 2, 18, 0.3);
    // A dress continues the shirt over the legs; otherwise the lower body's own dominant colour is the trousers.
    if (shirt) for (let i = 0; i < w * h; i++) if (owner[i] === 3 && free(i) && dE(at(i), shirt) < 14) cls[i] = crowdRegion.shirt;
    assign('trousers', crowdRegion.trousers, i => owner[i] === 3, 18, 0.3);
  }
  // Mottling: small authored specks enclosed by one region join it (glasses, eyes, prints and straps stay: they differ strongly or are large).
  let absorbed = 0;
  for (let pass = 0; pass < 2; pass++) {
    const next = cls.slice();
    for (let y = 2; y < h - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        if (!owner[i] || face[i] || cls[i] !== crowdRegion.authored) continue;
        const counts = new Map<number, number>();
        let n = 0;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const j = i + dy * w + dx;
            if (!owner[j]) continue;
            n++;
            counts.set(cls[j], (counts.get(cls[j]) ?? 0) + 1);
          }
        let best: number = crowdRegion.authored,
          votes = 0;
        for (const [c, v] of counts)
          if (c !== crowdRegion.authored && v > votes) {
            best = c;
            votes = v;
          }
        const name = Object.entries(crowdRegion).find(([, v]) => v === best)?.[0] ?? '',
          reference = colours[name === 'skinMask' ? 'skin' : name];
        if (!reference || votes < n * (best === crowdRegion.shirt || best === crowdRegion.trousers ? 0.6 : 0.72)) continue;
        if (dE(at(i), reference) < (best === crowdRegion.shirt || best === crowdRegion.trousers ? 42 : 26)) {
          next[i] = best;
          absorbed++;
        }
      }
    cls.set(next);
  }
  // Bake bleed: an enclosed authored patch that carries another region's paint (or nearly its own) joins its surround.
  // Features keep their own colours (red lanyard, black frames, badge) and survive; so do patches touching two regions.
  const seen = new Uint8Array(w * h),
    stack: number[] = [];
  const regionColour = (c: number) =>
    colours[
      Object.entries(crowdRegion).find(([, v]) => v === c)?.[0] === 'skinMask'
        ? 'skin'
        : (Object.entries(crowdRegion).find(([, v]) => v === c)?.[0] ?? '')
    ];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !owner[start] || cls[start] !== crowdRegion.authored) continue;
    const members: number[] = [],
      border = new Map<number, number>();
    let edge = 0;
    const mean = [0, 0, 0];
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      members.push(i);
      for (let c = 0; c < 3; c++) mean[c] += labs[i * 3 + c];
      const x = i % w,
        y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0 || !owner[j]) continue;
        if (cls[j] === crowdRegion.authored && owner[j] === owner[start]) {
          if (!seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        } else if (cls[j] !== crowdRegion.authored) {
          edge++;
          border.set(cls[j], (border.get(cls[j]) ?? 0) + 1);
        }
      }
    }
    // White sclera and dark pupils can average close to skin, even though each
    // is an intentional high-contrast feature. Never fill a facial island.
    if (!edge || members.some(i => face[i])) continue;
    const [surround, votes] = [...border].sort((a, b) => b[1] - a[1])[0],
      reference = regionColour(surround);
    if (!reference || votes < edge * 0.8 || members.length > (6000 * w * h) / (1024 * 1024)) continue;
    const colour: Lab = [mean[0] / members.length, mean[1] / members.length, mean[2] / members.length];
    const bleed = Object.entries(colours).some(
      ([name, c]) => name !== Object.entries(crowdRegion).find(([, v]) => v === surround)?.[0] && dE(colour, c) < 22,
    );
    if (!bleed && dE(colour, reference) >= 42) continue;
    for (const i of members) cls[i] = surround;
    absorbed += members.length;
  }
  if (coveredUniform)
    for (let i = 0; i < cls.length; i++) if (!skinEligible[i] && cls[i] === crowdRegion.skin) cls[i] = crowdRegion.authored;
  // Native infected retain their original identity's palette, while sharing
  // the civilian flattening and face/limb classification machinery.
  if (authoredPalette)
    for (const [name, candidates] of Object.entries(authoredPalette)) {
      const original = colours[name];
      const choices = candidates.map(rgb => lab(...rgb));
      colours[name] = original ? choices.sort((a, b) => dE(a, original) - dE(b, original))[0] : choices[0];
    }
  if (authoredPalette?.hair && authoredPalette.hair.length > 1) {
    // Back-of-head paint can inherit the blouse's pink/red across the neck.
    // A named, multi-swatch hair contract identifies this full hair mass;
    // generic woodWarm exports can also carry a cap and retain their paint.
    // Keep the measured face and eyes outside this repair.
    const choices = authoredPalette.hair.map(rgb => lab(...rgb));
    for (let i = 0; i < cls.length; i++)
      if (owner[i] === 1 && !face[i]) {
        const source = at(i),
          reference = choices.reduce((best, colour) => (dE(source, colour) < dE(source, best) ? colour : best));
        const rgb = labToSrgb([reference[0] + Math.max(-8, Math.min(8, (source[0] - reference[0]) * 0.3)), reference[1], reference[2]]);
        for (let c = 0; c < 3; c++) data[i * 4 + c] = rgb[c];
        cls[i] = crowdRegion.authored;
      }
  }
  // Named story people retain their authored complexion rather than the per-person crowd palette.
  if (authoredSkin) {
    for (let i = 0; i < cls.length; i++) if (cls[i] === crowdRegion.skin) cls[i] = crowdRegion.skinMask;
    if (typeof authoredSkin === 'string')
      colours.skin = lab(...([1, 3, 5].map(offset => parseInt(authoredSkin.slice(offset, offset + 2), 16)) as [number, number, number]));
  }
  // Flatten each region to its own hue, keeping a third of the paint's lightness variation (toy masses, not TRELLIS noise); garments move to the tint reference.
  const shares: Record<string, number> = {};
  for (const [name, value] of Object.entries(crowdRegion)) {
    let n = 0,
      mean = 0;
    for (let i = 0; i < w * h; i++)
      if (owner[i] && cls[i] === value) {
        n++;
        mean += labs[i * 3];
      }
    shares[name] = n;
    const reference = colours[name === 'skinMask' ? 'skin' : name];
    if (!n || !reference || value === crowdRegion.authored) continue;
    mean /= n;
    const target = crowdRegionLuminance[name as keyof typeof crowdRegionLuminance];
    for (let i = 0; i < w * h; i++)
      if (owner[i] && cls[i] === value) {
        const L = reference[0] + Math.max(-8, Math.min(8, (labs[i * 3] - mean) * 0.3));
        const rgb = labToSrgb([L, reference[1], reference[2]]);
        const scale =
          !authoredPalette && target && (garments || value === crowdRegion.skin)
            ? target / Math.max(1e-4, luminance(...labToSrgb(reference)))
            : 1;
        for (let c = 0; c < 3; c++) data[i * 4 + c] = toSrgb(LINEAR[rgb[c]] * scale);
      }
  }
  // Ragged single-texel class noise along region borders: a texel outvoted 6:2 by one neighbouring class joins it.
  {
    const next = cls.slice();
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!owner[i] || (face[i] && cls[i] === crowdRegion.authored)) continue;
        const votes = new Map<number, number>();
        for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1])
          if (owner[j]) votes.set(cls[j], (votes.get(cls[j]) ?? 0) + 1);
        for (const [c, v] of votes)
          if (c !== cls[i] && v >= 6) {
            next[i] = c;
            break;
          }
      }
    cls.set(next);
  }
  if (authoredPalette) {
    // The hat fitter reads vertex skin regions, not atlas alpha. Without this
    // stream bakeInfected treats the whole head (including hair) as bare skin,
    // making hats grow to the ponytail and float above the actual skull.
    const previous = prim.getAttribute('_CROWD_REGION'),
      values = new Float32Array(uv.getCount());
    const head = joints.indexOf('head'),
      inverse = new Matrix4().fromArray(body!.getSkin()!.listJoints()[head].getWorldMatrix()).invert();
    const eyeBounds = new Box3(),
      point = new Vector3();
    if (eyes)
      for (let i = 0; i < eyes.getCount(); i++) eyeBounds.expandByPoint(point.fromArray(eyes.getElement(i, [])).applyMatrix4(inverse));
    const centre = eyeBounds.getCenter(new Vector3()),
      span = eyeBounds.getSize(new Vector3()),
      faceVertices: { i: number; distance: number; key: string }[] = [];
    for (let i = 0; i < values.length; i++) {
      const at = uv.getElement(i, []),
        x = Math.max(0, Math.min(w - 1, Math.floor(at[0] * w))),
        y = Math.max(0, Math.min(h - 1, Math.floor(at[1] * h)));
      const kind = cls[y * w + x];
      values[i] =
        (previous?.getScalar(i) ?? 0) > 1.5 ? previous!.getScalar(i) : Number(kind === crowdRegion.skin || kind === crowdRegion.skinMask);
      if (part.getScalar(i) === head && !eyeBounds.isEmpty()) {
        point.fromArray(position.getElement(i, [])).applyMatrix4(inverse);
        const face =
          point.y >= centre.y - 0.28 &&
          point.y <= eyeBounds.max.y + 0.025 &&
          point.x >= centre.x - 0.26 &&
          point.x <= eyeBounds.max.x + 0.04 &&
          Math.abs(point.z - centre.z) <= span.z * 0.8;
        // Only mark the measured face as skin. The remaining authored head
        // may contain hair, cap, eyebrows or beard: it must not become a hair
        // discard tag when an explicit accessory is worn.
        values[i] = face ? 1 : 0;
        if (face)
          faceVertices.push({
            i,
            distance: point.distanceToSquared(centre),
            key: point
              .toArray()
              .map(value => Math.round(value * 1e5))
              .join(','),
          });
      }
    }
    // Far meshes may have no UV sample inside a narrow facial island. Keep a
    // measured face seed in geometry at every LOD rather than reverting to hair.
    const seeds = new Set(faceVertices.filter(({ i }) => values[i] === 1).map(vertex => vertex.key));
    if (seeds.size < 4) {
      for (const vertex of faceVertices.sort((a, b) => a.distance - b.distance)) {
        seeds.add(vertex.key);
        if (seeds.size >= 4) break;
      }
      for (const { i, key } of faceVertices) if (seeds.has(key)) values[i] = 1;
    }
    prim.setAttribute('_CROWD_REGION', doc.createAccessor().setType('SCALAR').setArray(values));
  }
  if (authoredPalette)
    for (let i = 0; i < cls.length; i++)
      if (cls[i] === crowdRegion.hair || cls[i] === crowdRegion.shirt || cls[i] === crowdRegion.trousers) cls[i] = crowdRegion.authored;
  if (coveredUniform)
    for (let i = 0; i < cls.length; i++) if (!skinEligible[i] && cls[i] === crowdRegion.skin) cls[i] = crowdRegion.authored;
  // Gutters take their nearest island's class: whole 4x4 blocks then carry one value, which keeps the alpha slice small.
  const out = cls.slice(),
    queue: number[] = [];
  for (let i = 0; i < w * h; i++) if (owner[i]) queue.push(i);
  const filled = owner.map(v => (v ? 1 : 0));
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head],
      x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < w * h && !filled[j]) {
        filled[j] = 1;
        out[j] = out[i];
        // Fixed dark complexions need matching RGB gutters as well as classes:
        // leaving the old peach padding creates a bright line at every UV seam.
        if (originalRgb) for (let c = 0; c < 3; c++) data[j * 4 + c] = data[i * 4 + c];
        queue.push(j);
      }
  }
  // A named prop can share the atlas while occupying UVs outside the body.
  // Those graphics are authored paint, rather than gutters to extend skin into.
  const sourceImage = Buffer.from(map.getImage()!);
  for (const node of doc.getRoot().listNodes())
    if (node !== body)
      for (const other of node.getMesh()?.listPrimitives() ?? []) {
        const otherMap = other.getMaterial()?.getBaseColorTexture(),
          otherUv = other.getAttribute('TEXCOORD_0');
        if (!otherMap || !otherUv || !Buffer.from(otherMap.getImage() ?? []).equals(sourceImage)) continue;
        const xs: number[] = [],
          ys: number[] = [];
        for (let i = 0; i < otherUv.getCount(); i++) {
          const at = otherUv.getElement(i, []);
          xs.push(at[0] * w);
          ys.push(at[1] * h);
        }
        const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2),
          x1 = Math.min(w - 1, Math.ceil(Math.max(...xs)) + 2);
        const y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2),
          y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)) + 2);
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const i = y * w + x;
            out[i] = crowdRegion.authored;
            if (originalRgb) for (let c = 0; c < 3; c++) data[i * 4 + c] = originalRgb[i * 4 + c];
          }
      }
  // ETC1S pays per distinct block pattern: classes are written per CELL x CELL cell (majority, ties to the tinted class).
  const cell = Number(process.env.CROWD_REGION_CELL ?? 4);
  for (let y = 0; y < h; y += cell)
    for (let x = 0; x < w; x += cell) {
      const votes = new Map<number, number>();
      let feature = false;
      for (let dy = 0; dy < cell; dy++)
        for (let dx = 0; dx < cell; dx++) {
          const i = (y + dy) * w + x + dx,
            c = out[i];
          feature ||= !!face[i] && cls[i] === crowdRegion.authored;
          votes.set(c, (votes.get(c) ?? 0) + (owner[i] ? 4 : 1) + (c === crowdRegion.authored ? 0 : 0.5));
        }
      const value = [...votes].sort((a, b) => b[1] - a[1])[0][0];
      // At eyes and brows retain individual classes: forcing the whole block to
      // authored leaves normalised skin pixels untinted, making yellow face tiles.
      for (let dy = 0; dy < cell; dy++)
        for (let dx = 0; dx < cell; dx++) {
          const i = (y + dy) * w + x + dx;
          data[i * 4 + 3] = Math.round((((feature ? out[i] : value) + 1) * 255) / 7);
        }
    }
  // Gear (props) shares the body's atlas; every copy of the source image takes the classed one.
  const original = Buffer.from(map.getImage()!),
    classed = new Uint8Array(PNG.sync.write(png));
  for (const texture of doc.getRoot().listTextures())
    if (texture === map || Buffer.from(texture.getImage() ?? []).equals(original)) texture.setImage(classed).setMimeType('image/png');
  const total = Object.values(shares).reduce((a, b) => a + b, 0) || 1;
  return {
    width: w,
    height: h,
    garments,
    absorbed,
    shares: Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, +(v / total).toFixed(4)])),
    colours: Object.fromEntries(Object.entries(colours).map(([k, v]) => [k, v.map(n => +n.toFixed(1))])),
  };
}
/** Some L1 sources carry PNG bytes pngjs rejects; CoreGraphics reads them (opaque, so its premultiplication is harmless). */
function decodePng(image: Uint8Array): PNG {
  try {
    return PNG.sync.read(Buffer.from(image));
  } catch {
    const directory = mkdtempSync(join(tmpdir(), 'crowd-regions-')),
      path = join(directory, 'atlas.png');
    try {
      writeFileSync(path, image);
      execFileSync('sips', ['-s', 'format', 'png', path, '--out', join(directory, 'out.png')], { stdio: 'ignore' });
      return PNG.sync.read(readFileSync(join(directory, 'out.png')));
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
}
function labToSrgb([L, A, B]: Lab): [number, number, number] {
  const fy = (L + 16) / 116,
    fx = fy + A / 500,
    fz = fy - B / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047,
    Y = inv(fy),
    Z = inv(fz) * 1.08883;
  const R = 3.2406 * X - 1.5372 * Y - 0.4986 * Z,
    G = -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
    Bl = 0.0557 * X - 0.204 * Y + 1.057 * Z;
  return [toSrgb(R), toSrgb(G), toSrgb(Bl)];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { assetIO } = await import('./io');
  const [input, prefix] = process.argv.slice(2),
    doc = await (await assetIO()).read(input);
  const report = classifyCrowdAtlas(doc, process.argv.includes('--garments'));
  console.log(JSON.stringify(report));
  const map = doc
    .getRoot()
    .listNodes()
    .find(n => n.getName() === 'skin_body')!
    .getMesh()!
    .listPrimitives()[0]
    .getMaterial()!
    .getBaseColorTexture()!;
  const png = PNG.sync.read(Buffer.from(map.getImage()!)),
    rgb = new PNG({ width: png.width, height: png.height }),
    classes = new PNG({ width: png.width, height: png.height });
  const palette = [
    [200, 120, 40],
    [255, 200, 170],
    [80, 140, 255],
    [40, 60, 120],
    [255, 120, 200],
    [0, 0, 0],
    [40, 40, 40],
  ];
  for (let i = 0; i < png.width * png.height; i++) {
    for (let c = 0; c < 3; c++) rgb.data[i * 4 + c] = png.data[i * 4 + c];
    rgb.data[i * 4 + 3] = 255;
    const k = Math.round((png.data[i * 4 + 3] * 7) / 255) - 1;
    for (let c = 0; c < 3; c++) classes.data[i * 4 + c] = palette[k][c];
    classes.data[i * 4 + 3] = 255;
  }
  writeFileSync(`${prefix}.rgb.png`, PNG.sync.write(rgb));
  writeFileSync(`${prefix}.classes.png`, PNG.sync.write(classes));
}
