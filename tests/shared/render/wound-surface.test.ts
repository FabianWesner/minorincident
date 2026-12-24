import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Matrix4, Quaternion, Triangle, Vector3, type MeshBasicNodeMaterial } from 'three/webgpu';
import { expect, test } from 'vitest';
import bakes from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { CrowdPosePalette } from '../../../src/render/characters/CrowdPosePalette';
import { measureWoundFrame } from '../../../src/render/characters/combat/WoundAnchors';
import { Wounds, woundAnchor } from '../../../src/render/characters/combat/Wounds';
import type { Impact } from '../../../src/render/characters/combat/Impact';
import { infectedScale, megaAlphaDrawnHeight } from '../../../src/render/npc/figureHeight';
import { packCrowdParts } from '../../../src/render/assets/crowdParts';
import { infectedClips } from '../../../src/render/characters/crowdClipNames';
import { posedGeometry } from '../../../src/render/characters/posedGeometry';
import {
  fitWeakSpot,
  poseWeakSpot,
  weakSpotGeometry,
  weakSpotMaterial,
  weakSpotMetrics,
} from '../../../src/render/characters/combat/WeakSpot';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import type { CrowdClip } from '../../../src/render/assets/crowd';

const assetDefs = new Map((manifest as { id: string; dimensions: { y: number } }[]).map(asset => [asset.id, asset]));
const quadruped = /^(?:amb\.|inf\.)(dog|cat|crow|lion|lioness|gorilla|elephant|zebra|flamingo|monkey)(?:\.|$)/;
const sourceWounds = [
  { zone: 'torso' as const, type: 'bullet' as const, count: 1, tick: 1, heightM: 1.15 },
  { zone: 'head' as const, type: 'cut' as const, count: 1, tick: 1, heightM: 1.62 },
  { zone: 'armL' as const, type: 'blunt' as const, count: 1, tick: 1, heightM: 1.25 },
  { zone: 'legR' as const, type: 'cut' as const, count: 1, tick: 1, heightM: 0.6 },
];
const hitMark: Impact = {
  tick: 1,
  until: 2,
  forward: 1,
  lateral: 0,
  spin: 0,
  strength: 1,
  family: 'slash',
  lift: 0,
  zone: 'torso',
  side: 1,
  prone: false,
  falling: false,
};
const matrix = new Matrix4(),
  position = new Vector3(),
  orientation = new Quaternion(),
  instanceScale = new Vector3(),
  partMatrix = new Matrix4(),
  corner = new Vector3();

/** Mirror CrowdBatches.standingScale for an asset id (it needs the registry manifest). */
function standingScale(id: string) {
  if (id === 'amb.dog' || /^inf\.dog(?:\.|$)/.test(id)) return 0.76;
  if (id.startsWith('amb.') || quadruped.test(id)) return 1;
  const skin = assetDefs.get('skin.' + id);
  return skin ? infectedScale(id, skin.dimensions.y) : 1;
}

function loadFigure(key: string) {
  const id = key.split(':')[0],
    bytes = gunzipSync(readFileSync('public' + (bakes as Record<string, string>)[key])),
    { geometry, clip } = decodeCivilianBake(Uint8Array.from(bytes).buffer);
  clip.woundFrame = measureWoundFrame(geometry, clip);
  expect(clip.woundFrame, id).toBeDefined();
  return { id, geometry, clip };
}

function posedBounds(
  clip: CrowdClip,
  part: string,
  bounds: { min: readonly number[]; max: readonly number[] },
  transform: Matrix4,
  poses: CrowdPosePalette,
) {
  const bone = poses.part(0, 0, 1, clip.parts.indexOf(part), partMatrix).premultiply(transform);
  const minimum = [Infinity, Infinity, Infinity],
    maximum = [-Infinity, -Infinity, -Infinity];
  for (const x of [bounds.min[0], bounds.max[0]])
    for (const y of [bounds.min[1], bounds.max[1]])
      for (const z of [bounds.min[2], bounds.max[2]]) {
        corner.set(x, y, z).applyMatrix4(bone);
        for (let axis = 0; axis < 3; axis++) {
          const value = corner.getComponent(axis);
          if (value < minimum[axis]) minimum[axis] = value;
          if (value > maximum[axis]) maximum[axis] = value;
        }
      }
  return { minimum, maximum };
}

function checkFigure(key: string, wounds: Wounds, localExtents: number[]) {
  const { id, geometry: baked, clip } = loadFigure(key),
    poses = new CrowdPosePalette(clip, 2),
    figureScale = standingScale(id),
    basePose = poses.part(0, 0, 1, clip.parts.indexOf('torso'), partMatrix),
    modelScale = Math.hypot(basePose.elements[4], basePose.elements[5], basePose.elements[6]),
    totalScale = figureScale * modelScale,
    figureHeight = clip.woundFrame!.height * totalScale,
    transform = new Matrix4()
      .makeRotationY(0.4)
      .scale(new Vector3(figureScale, figureScale, figureScale))
      .setPosition(3, 0.7, 5);
  try {
    const entity = {
      id: 2,
      transform: { x: 3, y: 0.7, z: 5, yaw: 0.4 },
      body: { v: 1, missing: ['foreArmL'], wounds: sourceWounds },
    } as unknown as EntitySnapshot;
    wounds.begin(true, true, false);
    wounds.crowd(entity, poses, 0, poses.sample(entity.id, 'idle', 0, 0), transform);
    expect(wounds.mesh.count, id).toBe(5);
    for (let i = 0; i < wounds.mesh.count; i++) {
      wounds.mesh.getMatrixAt(i, matrix);
      matrix.decompose(position, orientation, instanceScale);
      const worldExtents = localExtents.map((extent, axis) => extent * Math.abs(instanceScale.getComponent(axis))),
        maxWorld = Math.max(...worldExtents);
      // A patch/cap may never approach the figure's own scale.
      expect(maxWorld, `${id}: decal ${i} relative to figure height`).toBeLessThanOrEqual(0.16 * figureHeight + 1e-6);
      const surface = wounds.mesh.geometry.attributes.cutSurface;
      expect(surface.getX(i), `${id}: seam caps and wound patches are distinct`).toBe(i === 0 ? 1 : 0);
      if (i === 0) {
        // The cut cap sits at the elbow pivot and never exceeds the whole arm chain's section.
        const chain = ['foreArmL', 'armL', 'handL']
          .map(part => clip.woundFrame!.parts[part])
          .filter((bounds): bounds is NonNullable<typeof bounds> => !!bounds)
          .map(
            bounds => Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]) * totalScale,
          );
        expect(chain.length, `${id}: arm chain bounds`).toBeGreaterThan(0);
        expect(maxWorld, `${id}: forearm cap relative to arm`).toBeLessThanOrEqual(0.95 * Math.max(...chain) + 1e-6);
        const joint = poses.part(0, 0, 1, clip.parts.indexOf('foreArmL'), partMatrix).premultiply(transform);
        expect(position.distanceTo(new Vector3().setFromMatrixPosition(joint)), `${id}: cap at the joint`).toBeLessThanOrEqual(0.025);
        continue;
      }
      const zone = sourceWounds[i - 1].zone,
        heightM = sourceWounds[i - 1].heightM,
        part = woundAnchor(clip, zone, heightM),
        bounds = clip.woundFrame!.parts[part];
      expect(bounds, `${id}: ${zone} surface bounds on ${part}`).toBeDefined();
      const partExtents = [bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]].map(
        extent => extent * totalScale,
      );
      expect(maxWorld, `${id}: ${zone} wound relative to ${part}`).toBeLessThanOrEqual(0.85 * Math.max(...partExtents) + 1e-6);
      // The patch centre lies within its part's posed bounds (on the surface, not floating off the body).
      const { minimum, maximum } = posedBounds(clip, part, bounds, transform, poses),
        margin = maxWorld * 0.5;
      for (let axis = 0; axis < 3; axis++) {
        expect(position.getComponent(axis), `${id}: ${zone} wound stays on ${part}`).toBeGreaterThanOrEqual(minimum[axis] - margin);
        expect(position.getComponent(axis), `${id}: ${zone} wound stays on ${part}`).toBeLessThanOrEqual(maximum[axis] + margin);
      }
    }
    // A bodied figure owns its body wounds and ignores a bodyless hit-mark entry for the same id.
    wounds.mark(entity.id, hitMark);
    wounds.begin(true, true, false);
    wounds.crowd(entity, poses, 0, poses.sample(entity.id, 'idle', 0, 0), transform);
    expect(wounds.mesh.count, `${id}: bodied figure gets no extra bodyless mark`).toBe(5);
    // A bodyless figure still gets its latest hit patch, never a seam cap.
    const bodyless = { id: 3, transform: { x: 3, y: 0.7, z: 5, yaw: 0.4 } } as unknown as EntitySnapshot;
    wounds.mark(bodyless.id, hitMark);
    wounds.begin(true, true, false);
    wounds.crowd(bodyless, poses, 0, poses.sample(bodyless.id, 'idle', 0, 0), transform);
    expect(wounds.mesh.count, `${id}: bodyless hit mark`).toBe(1);
    expect(wounds.mesh.geometry.attributes.cutSurface.getX(0), `${id}: bodyless mark is a wound patch`).toBe(0);
  } finally {
    wounds.clear();
    poses.texture.dispose();
    baked.dispose();
  }
}

test(
  'wound and cut-cap decals scale to every figure kind, stay on their body part and never mark a bodied figure twice',
  { timeout: 120_000 },
  () => {
    const keys = Object.keys(bakes).filter(key => key.endsWith(':lod0:infected')),
      wounds = new Wounds(),
      geometry = wounds.mesh.geometry;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!,
      localExtents = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
    expect((wounds.mesh.material as MeshBasicNodeMaterial).colorNode, 'wounds use the cut/blood texture, not a flat colour').toBeTruthy();
    try {
      expect(keys.length, 'every crowd figure kind is covered').toBeGreaterThan(20);
      for (const key of keys) checkFigure(key, wounds, localExtents);
    } finally {
      wounds.dispose();
    }
  },
);

const megaLooks = ['inf.mega-alpha', 'inf.mega-alpha-ember', 'inf.mega-alpha-ashen'];
const weakSpotSurfaces = megaLooks.flatMap(look => ['lod0', 'lod1', 'lod2'].map(lod => `${look}:${lod}:infected`));

test.each(weakSpotSurfaces)('the L10 Mega weak spot lies on the skin of %s through every movement', key => {
  const { geometry: baked, clip } = loadFigure(key),
    poses = new CrowdPosePalette(clip, 1),
    fit = fitWeakSpot(baked),
    patch = weakSpotGeometry(),
    points = patch.getAttribute('position'),
    transform = new Matrix4().makeRotationY(0.6).setPosition(2, 0, -3),
    inverse = transform.clone().invert(),
    expected = new Vector3(),
    normal = new Vector3(),
    skin = new Triangle();
  packCrowdParts(baked);
  const size = weakSpotMetrics(clip.woundFrame!.height);
  expect(fit.points.every(Number.isFinite), 'every point found skin under it').toBe(true);
  // Each point stands off the outside of the back by the lift, and follows that skin in every authored frame.
  const surface = baked.getAttribute('position');
  let behind = Infinity;
  for (let i = 0; i < surface.count; i++) behind = Math.min(behind, surface.getX(i));
  for (let i = 0; i < points.count; i++) expect(fit.points[i * 3]).toBeLessThan(0);
  for (let i = 0; i < points.count; i++) expect(fit.points[i * 3]).toBeGreaterThan(behind - size.lift * 1.01);
  for (let i = 0; i < points.count; i++) expect([...fit.shares.values()].reduce((sum, row) => sum + row[i * 4 + 3], 0)).toBeCloseTo(1, 4);
  // The spot closes when he dies, so his falls do not count.
  const falls = /^(die|flung|death-)/;
  for (let frame = 0; frame < clip.frames; frame += 7) {
    if (falls.test(infectedClips[Math.floor(frame / 24)] ?? '')) continue;
    const posed = posedGeometry(baked, clip, frame, [], false),
      at = posed.getAttribute('position'),
      faces = posed.index!;
    poseWeakSpot(patch, fit, { poses, frame, blend: [0, 1], transform });
    // The middle of the patch and the middles of its four quarters (9 x 9 grid).
    for (const i of [40, 20, 24, 56, 60]) {
      expected.fromBufferAttribute(points, i).applyMatrix4(inverse);
      let nearest = Infinity,
        out = 0;
      for (let face = 0; face < faces.count; face += 3) {
        skin.setFromAttributeAndIndices(at, faces.getX(face), faces.getX(face + 1), faces.getX(face + 2));
        const d = skin.closestPointToPoint(expected, corner).distanceTo(expected);
        if (d >= nearest || !skin.getArea()) continue;
        nearest = d;
        out = expected.clone().sub(corner).dot(skin.getNormal(normal));
      }
      // A crease of the far detail level may take 7 mm of it.
      expect(out, `frame ${frame}, point ${i}: outside the skin`).toBeGreaterThan(-0.4 * size.lift);
      expect(nearest, `frame ${frame}, point ${i}: on the skin`).toBeLessThan(1.5 * size.lift);
    }
    posed.dispose();
  }
  poses.texture.dispose();
  patch.dispose();
  baked.dispose();
});

test('the L10 Mega weak spot is a small cut-out back wound on his torso', () => {
  const { geometry: baked, clip } = loadFigure('inf.mega-alpha:lod0:infected');
  const frame = clip.woundFrame!,
    scale = megaAlphaDrawnHeight / frame.height,
    torso = frame.parts.torso,
    poses = new CrowdPosePalette(clip, 1),
    rest = new Matrix4().makeRotationY(0).scale(new Vector3(scale, scale, scale));
  expect(torso).toBeDefined();
  const { minimum, maximum } = posedBounds(clip, 'torso', torso, rest, poses);
  const torsoWidth = maximum[2] - minimum[2],
    torsoHeight = maximum[1] - minimum[1],
    backSurface = -minimum[0],
    torsoCentre = (minimum[1] + maximum[1]) / 2,
    size = weakSpotMetrics(megaAlphaDrawnHeight);
  expect(size.width, 'weak spot width relative to torso').toBeLessThanOrEqual(0.35 * torsoWidth);
  expect(size.height, 'weak spot height relative to torso').toBeLessThanOrEqual(0.65 * torsoHeight);
  expect(size.lift, 'weak spot thickness relative to torso').toBeLessThanOrEqual(0.15 * Math.min(torsoWidth, torsoHeight));
  expect(weakSpotMetrics(megaAlphaDrawnHeight * 2).width, 'weak spot scales with figure size').toBeCloseTo(size.width * 2);
  const patchGeometry = weakSpotGeometry();
  poseWeakSpot(patchGeometry, fitWeakSpot(baked), { poses, frame: 0, blend: [0, 1], transform: rest });
  poses.texture.dispose();
  patchGeometry.computeBoundingBox();
  const bounds = patchGeometry.boundingBox!,
    centre = bounds.getCenter(new Vector3());
  expect(Math.abs(-bounds.min.x - backSurface), 'weak spot sits on the back surface').toBeLessThan(0.05 * megaAlphaDrawnHeight);
  expect(Math.abs(centre.y - torsoCentre), 'weak spot sits on the torso').toBeLessThan(0.08 * megaAlphaDrawnHeight);
  expect(patchGeometry.getAttribute('uv')).toBeDefined();
  const { material, map } = weakSpotMaterial();
  expect(material.map).toBe(map);
  expect(material.alphaTest, 'ragged cut-out edge, not an opaque disc').toBeGreaterThan(0.2);
  expect(material.transparent, 'alpha-tested cut-out rather than a blended ball').not.toBe(true);
  expect(material.depthTest, 'depth-tested so the body occludes it').not.toBe(false);
  const pixels = map.image.data as Uint8Array,
    alphas = new Set<number>(),
    colours = new Set<number>();
  for (let i = 0; i < pixels.length; i += 4) {
    alphas.add(pixels[i + 3]);
    colours.add((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]);
  }
  expect(alphas.has(0), 'transparent outside the torn wound').toBe(true);
  expect(alphas.has(255), 'opaque inside the wound').toBe(true);
  expect(colours.size, 'textured blood/tissue, not one flat colour').toBeGreaterThan(5);
  patchGeometry.dispose();
  material.dispose();
  map.dispose();
  baked.dispose();
});
