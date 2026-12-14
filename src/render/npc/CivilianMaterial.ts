import { livingStencil } from '../characters/figureStencil';
import { paintedSkinMask } from '../characters/paintedSkin';
import { crowdRegionOf, crowdRegionSkin, crowdRegionTint } from '../characters/crowdRegions';
import { crowdAppearanceColor, crowdSkinColor, crowdHeadwearVisibility, crowdCoveredScalp } from '../characters/CrowdAppearance';
import { type Node, DoubleSide, FrontSide, MeshLambertNodeMaterial, type DataTexture, type Texture } from 'three/webgpu';
import {
  attribute,
  mat4,
  mix,
  normalGeometry,
  positionGeometry,
  vec3,
  vec4,
  cameraViewMatrix,
  luminance,
  time,
  sin,
  texture as sampleTexture,
  varying,
  float,
} from 'three/tsl';
import { poseTexture } from '../assets/crowd';
import { skinnedCrowdMatrix } from '../characters/skinnedCrowd';
import type { Materials } from '../Materials';
import { PaletteMaterial } from '../PaletteMaterial';
import { crowdTextureForDraw } from '../characters/crowdTexture';

type Entry = {
  material: MeshLambertNodeMaterial;
  pose: ReturnType<typeof poseTexture>;
  atlas?: ReturnType<typeof sampleTexture>;
  uses: number;
};
const caches = new WeakMap<Materials, Map<string, Entry>>();
type Graph = Omit<Entry, 'uses'> & { sources: number };
const graphs = new WeakMap<Materials, Map<string, Graph>>();
/** Per-vertex crowd attributes: part ids, variant, overlay (eye glow, turning, dirt, grip) and decay. */
function civilianAttributes() {
  const parts = attribute('_parts', 'vec4'),
    variant = attribute('_variant', 'vec4');
  // overlay.y >= 2 flags a pedestrian who is turning (eye glow = y - 2); y in 0..1 is the plain eye glow.
  const overlay = attribute('_overlay', 'vec4'),
    grip = overlay.z.lessThan(0).select(1, 0),
    dirt = overlay.z.max(0),
    turning = overlay.y.greaterThan(1.5).select(1, 0),
    eyeGlow = overlay.y.sub(turning.mul(2)),
    eye = parts.z.min(1),
    mark = float(0),
    vein = mark.equal(1).select(1, 0),
    blood = mark.equal(2).select(1, 0),
    socket = mark.equal(3).select(1, 0),
    decay = overlay.x;
  return { parts, variant, overlay, grip, dirt, turning, eyeGlow, eye, vein, blood, socket, decay };
}
/** Albedo (clothing, ash-green skin shift, blood, sockets, eyes) and the eye/skin glow. */
function civilianSurface(n: ReturnType<typeof civilianAttributes>, options: { atlas?: Texture; toyEyes?: boolean }, sculpted = false) {
  const { parts, variant, dirt, turning, eyeGlow, eye, blood, socket, decay } = n;
  // parts.y > 0: tinted garment, value = the shade's brightness relative to the main garment colour.
  const atlas = options.atlas ? crowdTextureForDraw(sampleTexture(options.atlas, attribute('uv', 'vec2'))) : undefined;
  const covered = variant.x.div(512).floor().mod(2).equal(1),
    coveredScalp = crowdCoveredScalp(
      parts.x
        .equal(3)
        .and(parts.z.lessThan(0.5))
        .and(parts.y.notEqual(-6))
        .and(parts.w.lessThan(4))
        .select(parts.w.div(3).mul(covered.select(1, 0)), 0),
    ),
    scalp = coveredScalp.w;
  // crowd-texture-quality: classed atlas regions take the person's tones (as the rigid crowd did), shading kept.
  const region = atlas ? crowdRegionOf(atlas, attribute('uv', 'vec2')) : undefined;
  const authoredClothing = atlas
    ? mix(
        crowdAppearanceColor(),
        crowdRegionTint(atlas.rgb, region!),
        parts.y.equal(-4).or(parts.y.equal(-5)).or(parts.y.lessThanEqual(-10)).select(0, 1),
      )
    : crowdAppearanceColor();
  const clothing = mix(authoredClothing, coveredScalp.xyz.mul(0.8), scalp);
  // Eye discs sample the atlas at their own disc UVs; their texel class is meaningless, so they never count as skin.
  // Same clothes and body: only the skin blends toward ash-green, blood darkens mouth and bite, eyes ignite.
  // Skin only: drained grey-green (desaturated, darker), at up to 70 % for the 40 % sim blend so it reads at distance.
  // QA1-10: the infected must read at the default zoom - clearly ash-green skin (full shift at the 40 % sim blend),
  // dark sockets, grimy clothes (same colours, 25 % darker) and blood; hair, clothes and body stay the person's own.
  const skinMask = atlas
    ? parts.y.equal(-11).select(
        1,
        crowdRegionSkin(region!, () => paintedSkinMask(atlas))
          .mul(scalp.oneMinus())
          .mul(parts.z.lessThan(1.5).select(1, 0)),
      )
    : parts.y.equal(-1).or(parts.y.equal(-26)).select(1, 0);
  const sick = mix(
      vec3(luminance(clothing)).mul(0.6),
      options.atlas ? vec3(0.42, 0.49, 0.35).mul(luminance(clothing).max(0.2)) : crowdSkinColor(true),
      0.8,
    ),
    skinShift = skinMask.mul(decay.mul(2.5).min(1));
  if (sculpted && !options.atlas) {
    // Narrow the value range as the colour drains. A wound must read as
    // infection in shadow, regardless of the living person's complexion.
    const pallor = vec3(0.35, 0.565, 0.44).mul(luminance(clothing).mul(0.12).add(0.95));
    const drained = mix(clothing, pallor, skinShift);
    const base = drained.mul(dirt.mul(-0.32).add(1)).mul(eye.mul(eyeGlow).oneMinus());
    const glow = vec3(5, 0.095, 0.024)
      .mul(eye.mul(eyeGlow))
      .add(vec3(0.08, 0.21, 0.04).mul(turning).mul(skinMask));
    return { atlas, covered, base, livingSkin: skinMask.sub(skinShift), glow: glow.add(vec3(0.021, 0.055, 0.036).mul(skinShift)) };
  }
  const sunken = mix(sick, vec3(0.18, 0.02, 0.03), socket.mul(0.9));
  const grimy = parts.y.lessThan(-3).select(clothing, clothing.mul(dirt.mul(-0.42).add(1)));
  const skin = mix(grimy, sunken, skinShift);
  const bloody = mix(skin, vec3(0.36, 0.02, 0.03), blood.mul(dirt).mul(0.9));
  const glowing = mix(bloody, vec3(0), options.atlas ? eye.mul(eyeGlow) : eye);
  // crowd-texture-quality: spectacled faces show their fitted eye discs as the toy eyes of the rigid crowd (white,
  // dark pupil): their small painted eyes vanish behind painted frames at game size, worst on darker skin tones.
  const discUV = attribute('uv', 'vec2').sub(0.5).mul(2).length();
  const base =
    options.atlas && options.toyEyes
      ? mix(
          glowing,
          discUV.lessThan(0.62).select(vec3(0.015), vec3(0.85)),
          parts.z.greaterThan(1.5).and(eyeGlow.lessThan(0.01)).select(1, 0),
        )
      : glowing;
  const eyeColor = vec3(1, 0.04373, 0.02843);
  const eyeStrength = attribute('uv', 'vec2').sub(0.5).mul(2).length().smoothstep(1, 0.55).mul(3).add(3);
  // Red glowing eyes in dark sockets. Kept below the bloom whiteout point: the emissive is a pure red (no luminance
  // normalisation, which pushed it to ~14x and bloomed the whole head white) at a capped strength.
  // The sockets glow a dim red around the eyes so the read survives 10-15 m, still far below the bloom whiteout.
  // A faint ash-green self-glow on infected skin so the colour shift survives building shadow (far below bloom).
  // E19-AC23: while turning, a sickly ash-green pulse throbs on the skin only (hair and clothes keep the person's own
  // colours, so it stays recognisably the same person); it reads at the game camera even when the body is down.
  const pulse = sin(time.mul(7.5).add(variant.x.mod(2).mul(9)))
    .mul(0.5)
    .add(0.5);
  const glow = eyeColor
    .mul(eye.mul(eyeStrength).add(socket.mul(0.75)))
    .mul(eyeGlow)
    .add(vec3(0.05, 0.1, 0.03).mul(skinShift).mul(dirt))
    .add(vec3(0.22, 0.4, 0.08).mul(turning).mul(pulse.mul(0.7).add(0.3)).mul(skinMask));
  return { atlas, covered, base, glow };
}
/** A new shared civilian graph: shaded material, skinned crowd position/normal and the surface masks. */
function newCivilianGraph(
  shading: Materials | undefined,
  doubleSided: boolean,
  initialTexture: DataTexture,
  options: { bindRow: number; atlas?: Texture; toyEyes?: boolean; sculpted?: boolean },
) {
  const pose = crowdTextureForDraw(poseTexture(initialTexture), true);
  const n = civilianAttributes(),
    { parts, overlay, grip, eyeGlow, eye, vein, decay } = n;
  const { atlas, covered, base, glow, livingSkin } = civilianSurface(n, options, options.sculpted);
  const material =
    shading?.shaded(base, glow, { livingSkin, emissiveOnly: eye.mul(eyeGlow), threat: eyeGlow.clamp(0, 1) }) ??
    Object.assign(new MeshLambertNodeMaterial(), { colorNode: base, emissiveNode: glow });
  // E25 night readability: crowd silhouettes take the preset's moonlit rim.
  livingStencil(material);
  if ('figureRim' in material) {
    material.figureRim.value = 0.25;
    material.figureFill.value = 2;
    material.figureFillNeutral.value = 1;
  }
  material.side = doubleSided ? DoubleSide : FrontSide;
  const instance = mat4(
      attribute('_crowd0', 'vec4'),
      attribute('_crowd1', 'vec4'),
      attribute('_crowd2', 'vec4'),
      attribute('_crowd3', 'vec4'),
    ),
    part = parts.x;
  const matrix = skinnedCrowdMatrix(pose, part, overlay.w, options.bindRow);
  const alternate = parts.x.equal(3).select(covered.select(1, 0), grip);
  const position = mix(positionGeometry, attribute('_gripPosition', 'vec3'), alternate);
  // A skinned vertex is in world bind space. Collapsing hidden crown vertices
  // to zero stretches its seam down to the body origin; discard the surface instead.
  material.positionNode = instance.mul(matrix.mul(vec4(position, 1))).xyz;
  const normal = instance.mul(matrix.mul(vec4(normalGeometry, 0))).xyz.transformDirection(cameraViewMatrix);
  material.normalNode = varying(normal, 'civilianSkinNormal');
  if (options.atlas) {
    const eyeDisc = parts.z.greaterThan(1.5),
      radius = attribute('uv', 'vec2').sub(0.5).mul(2).length();
    material.maskNode = eyeDisc
      .not()
      .or(options.toyEyes ? radius.lessThanEqual(1) : eyeGlow.greaterThan(0.01).and(radius.lessThanEqual(1)));
    material.userData.frozenSurfaceMask = eyeDisc.not();
  }
  {
    const visible = parts.w
      .lessThan(1024)
      .and(crowdHeadwearVisibility().greaterThan(0.5))
      .and(vein.lessThan(0.5).or(decay.greaterThan(0.25)));
    material.maskNode = material.maskNode ? (material.maskNode as Node<'bool'>).and(visible) : visible;
  }
  if (options.sculpted && !options.atlas) {
    material.maskNode = (material.maskNode as Node<'bool'>).and(parts.y.notEqual(-20).or(eyeGlow.greaterThan(0.25)));
  }
  return { material, pose, atlas };
}
/** Share shader nodes for each side/skin/sampler layout. Retain per-atlas
 * material identities for render ordering and Three's shadow references. */
export function civilianMaterial(
  shading: Materials | undefined,
  doubleSided: boolean,
  initialTexture: DataTexture,
  options: { bindRow: number; atlas?: Texture; toyEyes?: boolean; sculpted?: boolean } = { bindRow: 0 },
) {
  let cache = shading && caches.get(shading);
  if (!cache) {
    cache = new Map();
    if (shading) caches.set(shading, cache);
  }
  let graphCache = shading && graphs.get(shading);
  if (!graphCache) {
    graphCache = new Map();
    if (shading) graphs.set(shading, graphCache);
  }
  const map = options.atlas;
  const graphKey = JSON.stringify([
    doubleSided,
    options.bindRow,
    !!options.toyEyes,
    !!options.sculpted,
    map && [
      map.colorSpace,
      map.type,
      map.format,
      map.internalFormat,
      map.channel,
      map.minFilter,
      map.magFilter,
      map.wrapS,
      map.wrapT,
      map.flipY,
      map.premultiplyAlpha,
    ],
  ]);
  const key = `${graphKey}:${map?.uuid ?? 'plain'}`;
  let graph = graphCache.get(graphKey);
  let entry = cache.get(key);
  if (!entry) {
    if (graph) {
      const material =
        graph.material instanceof PaletteMaterial ? graph.material.frozenCopy() : new MeshLambertNodeMaterial().copy(graph.material);
      // Material.copy serializes userData; the frozen mask must retain its node.
      material.userData.frozenSurfaceMask = graph.material.userData.frozenSurfaceMask;
      entry = { material, pose: graph.pose, atlas: graph.atlas, uses: 0 };
      graph.sources++;
      cache.set(key, entry);
    } else {
      const { material, pose, atlas } = newCivilianGraph(shading, doubleSided, initialTexture, options);
      entry = { material, pose, atlas, uses: 0 };
      cache.set(key, entry);
      graph = { material, pose, atlas, sources: 1 };
      graphCache.set(graphKey, graph);
    }
  }
  const owned = entry,
    shared = graph!;
  owned.uses++;
  let released = false;
  return {
    material: owned.material,
    bindTexture: (value: DataTexture, atlas: Texture | undefined = options.atlas) => {
      owned.pose.value = value;
      if (owned.atlas && atlas) owned.atlas.value = atlas;
    },
    release: () => {
      if (released) return;
      released = true;
      if (--owned.uses === 0) {
        cache!.delete(key);
        owned.material.dispose();
        if (--shared.sources === 0) graphCache!.delete(graphKey);
      }
    },
  };
}
