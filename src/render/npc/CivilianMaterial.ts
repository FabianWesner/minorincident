import { infectedPortrait } from '../characters/emotion/infectedSurface';
import { livingFace } from '../characters/facialMotion';
import { complexionTint, irisEmission, portraitSurface, residentColor, wornLabel } from '../characters/portrait';
import { livingStencil } from '../characters/figureStencil';
import { paintedSkinMask } from '../characters/paintedSkin';
import { regionAlpha, crowdRegionOf, crowdRegionSkin, crowdRegionTint } from '../characters/crowdRegions';
import { crowdAppearanceColor, crowdHeadwearVisibility, crowdCoveredScalp } from '../characters/CrowdAppearance';
import { type Node, DoubleSide, FrontSide, MeshLambertNodeMaterial, type DataTexture, type Mesh, type Texture, Vector3, Vector4 } from 'three/webgpu';
import {
  Fn,
  attribute,
  mat4,
  mix,
  normalGeometry,
  positionGeometry,
  vec2,
  vec3,
  vec4,
  cameraViewMatrix,
  luminance,
  time,
  sin,
  texture as sampleTexture,
  varying,
  float,
  uint,
  uniform,
  objectGroup,
} from 'three/tsl';
import { capBits, capNames, ownCap } from '../assets/crowdParts';
import { woundCuts, woundsOf } from '../assets/rawEnds';
import { poseTexture } from '../assets/crowd';
import { skinnedCrowdMatrix } from '../characters/skinnedCrowd';
import type { Materials } from '../Materials';
import { PaletteMaterial } from '../PaletteMaterial';
import { assetView } from '../../assets/viewTraits';
import { crowdSurfaceBindings, crowdTextureForDraw, crowdTextureLayout, type CrowdFigurePaint } from '../characters/crowdTexture';

type CivilianSurfaceOptions = {
  bindRow: number;
  atlas?: Texture;
  toyEyes?: boolean;
  sculpted?: boolean;
};
type Entry = {
  material: MeshLambertNodeMaterial;
  pose: ReturnType<typeof poseTexture>;
  atlas?: ReturnType<typeof sampleTexture>;
  uses: number;
};
const caches = new WeakMap<Materials, Map<string, Entry>>();
type Graph = Omit<Entry, 'uses'> & { sources: number };
const graphs = new WeakMap<Materials, Map<string, Graph>>();
/** What a resident keeps of its own in the shared graph (viewTraits): daylight on grazing edges, and the strength of the
 * coloured outline where the shared one would draw a brown band round dark cloth. Bind it to the geometry (crowdSurfaceBindings). */
export function residentPaint(id: string): CrowdFigurePaint {
  const { edgeLight = [1, 0.68, 0.34], outline = 0.25 } = assetView(id) ?? {};
  return { edge: new Vector3(...edgeLight), outline, dyed: 1, redBalls: 0 };
}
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
    decay = overlay.x.lessThan(0).select(overlay.x.negate().sub(1), overlay.x);
  return { parts, variant, overlay, grip, dirt, turning, eyeGlow, eye, vein, blood, socket, decay };
}
/** Painted face of a resident, living or turned: colour, and the glow of the eyes in w. */
function residentFace(
  { parts, variant, eyeGlow }: ReturnType<typeof civilianAttributes>,
  deadSkin: Node<'bool'>,
  mask: Node<'float'>,
  surface: ReturnType<typeof portraitSurface>,
) {
  const dyed = uniform(1).setGroup(objectGroup).onObjectUpdate(({ object }) => crowdSurfaceBindings.get((object as Mesh).geometry)?.figure?.dyed ?? 1);
  const painted = residentColor(surface.rgb, mask, variant, deadSkin.select(1, 0), surface, dyed);
  const skin = complexionTint(mask, variant, dyed);
  const portraitMotion = infectedPortrait(variant.w, parts.x, deadSkin),
    living = livingFace(variant.w, false, mask, deadSkin);
  // One graph for colour and glow. Selecting each of them by itself wrote the whole face into the shader twice.
  const face = Fn(() => {
    const paint = painted.toVar(),
      glowing = irisEmission(mask).toVar(),
      tone = skin.toVar();
    // Both paints decide by themselves whether they draw: the infected one only on turned skin, the living one never there.
    const moving = portraitMotion.paint(paint, glowing).toVar(),
      turned = wornLabel(mask).select(vec4(paint, 0), moving).toVar(),
      alive = living(paint, tone).toVar();
    // Frozen bodies and severed heads have no moving lids. Without the light their painted irises are dark.
    const out = portraitMotion.code.lessThan(0.5).select(glowing.min(1).mul(eyeGlow.clamp(0, 1).oneMinus()), 0);
    return deadSkin.select(vec4(turned.rgb.mul(out.mul(-0.88).add(1)), turned.w), vec4(alive, glowing));
  })();
  return { face, portraitMotion };
}
/** Albedo (clothing, warm pallor, blood, sockets, eyes) and the eye/skin glow. */
function civilianSurface(
  n: ReturnType<typeof civilianAttributes>,
  options: { atlas?: Texture; toyEyes?: boolean },
  clock: Node<'float'>,
  sculpted = false,
) {
  const { parts, variant, dirt, turning, eyeGlow, eye, blood, socket, decay } = n;
  // parts.y > 0: tinted garment, value = the shade's brightness relative to the main garment colour.
  const uv = attribute('uv', 'vec2');
  // The upper row holds calm/panic. The lower row repeats the turned
  // portrait at the original UV width.
  const deadSkin = n.overlay.z.greaterThan(1.5);
  const panelUV = sculpted ? vec2(uv.x.add(n.overlay.x.lessThan(0).select(0.5, 0)), uv.y.mul(0.5).add(deadSkin.select(0.5, 0))) : uv;
  const atlas = options.atlas ? crowdTextureForDraw(sampleTexture(options.atlas, panelUV)) : undefined;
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
  // Fitted surfaces carry garment and portrait labels in albedo alpha.
  if (sculpted && atlas) {
    const bare = parts.y.equal(-1).or(parts.y.equal(-26)).select(1, 0);
    const mask = regionAlpha(atlas, panelUV);
    const surface = portraitSurface(atlas, panelUV);
    const { face, portraitMotion } = residentFace(n, deadSkin, mask, surface);
    const portrait = face.rgb;
    // Keep the eye sockets and facial contrast as the complexion drains.
    // Scripted residents have neutral masks, so include exposed skin paint. Authored bodies
    // label their own skin (122, or 88 where it takes the person's complexion) and cloth (126 and the wardrobe), whatever its colour.
    const label = mask.mul(255).round();
    const flesh = label.equal(128).select(paintedSkinMask(atlas), label.equal(82).or(label.equal(88)).or(label.equal(122)).select(1, 0));
    const shift = deadSkin.select(0, decay.mul(2.5).clamp(0, 1).mul(flesh));
    const drained = vec3(0.86, 0.98, 0.79).mul(luminance(portrait).mul(0.78).add(0.15));
    const grime = deadSkin.select(1, dirt.mul(-0.32).add(1));
    const glow = vec3(3.4, 0.025, 0.008).mul(face.w).mul(eyeGlow).mul(sin(clock.mul(13).add(variant.w.mod(512))).mul(0.13).add(0.95));
    return {
      portraitMotion,
      atlas,
      covered,
      base: mix(portrait, drained, shift).mul(grime),
      livingSkin: deadSkin.select(0, bare.mul(shift.oneMinus())),
      glow,
    };
  }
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
  // Full pallor at 40% decay. Hair and clothing retain the resident’s colours.
  const skinMask = atlas
    ? parts.y.equal(-11).select(
        1,
        crowdRegionSkin(region!, () => paintedSkinMask(atlas))
          .mul(scalp.oneMinus())
          .mul(parts.z.lessThan(1.5).select(1, 0)),
      )
    : parts.y.equal(-1).or(parts.y.equal(-26)).select(1, 0);
  const sick = vec3(0.57, 0.335, 0.28).add(luminance(clothing).mul(0.26)),
    skinShift = skinMask.mul(decay.mul(2.5).min(1));
  if (sculpted && !options.atlas) {
    const drained = mix(clothing, sick, skinShift);
    const base = drained.mul(dirt.mul(-0.32).add(1)).mul(eye.mul(eyeGlow).oneMinus());
    const glow = vec3(5, 0.095, 0.024)
      .mul(eye.mul(eyeGlow))
      .add(vec3(0.21, 0.07, 0.04).mul(turning).mul(skinMask));
    return { atlas, covered, base, livingSkin: skinMask.sub(skinShift), glow: glow.add(vec3(0.055, 0.026, 0.019).mul(skinShift)) };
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
  // A faint warm self-glow on infected skin so the colour shift survives building shadow (far below bloom).
  // E19-AC23: while turning, a sickly warm pulse throbs on the skin only (hair and clothes keep the person's own
  // colours, so it stays recognisably the same person); it reads at the game camera even when the body is down.
  const pulse = sin(time.mul(7.5).add(variant.x.mod(2).mul(9)))
    .mul(0.5)
    .add(0.5);
  const glow = eyeColor
    .mul(eye.mul(eyeStrength).add(socket.mul(0.75)))
    .mul(eyeGlow)
    .add(vec3(0.1, 0.04, 0.03).mul(skinShift).mul(dirt))
    .add(vec3(0.4, 0.13, 0.08).mul(turning).mul(pulse.mul(0.7).add(0.3)).mul(skinMask));
  return { atlas, covered, base, glow };
}
/** Raw flesh at a cut that has no end of its own (`residentStumps`). A lost joint shrinks to nothing, so the length left of the skin
 * matrix tells how much of a vertex folded away with it: a dark rim at the sleeve, meat further in. Where the body is closed under
 * the lost limb there is also a round wound on what stays (`cutWounds`), with the bone in its middle. */
function cutFlesh(matrix: Node<'mat4'>, overlay: Node<'vec4'>, part: Node<'float'>) {
  const left = matrix.mul(vec4(0, 1, 0, 0)).xyz.length(),
    bare = overlay.z.greaterThan(2).and(overlay.z.fract().greaterThan(0.1));
  // Two outputs only: WebGPU allows 16 in all.
  const at = varying(vec4(positionGeometry, bare.select(left.oneMinus(), 0)), 'civilianCutFlesh'),
    // The own bits of all cuts, from bit 0, and whether this is a limb.
    which = varying(vec2(bare.select(overlay.z.sub(2).div(capBits[ownCap]).floor(), 0), part.greaterThan(trunkJoints).select(1, 0)), 'civilianCuts'),
    lost = at.w,
    limb = which.y.greaterThan(0.5),
    rest = vec3(at.x, at.y, at.z.abs()),
    mask = uint(which.x.round()),
    torn = at.x.mul(170).sin().add(at.y.mul(210).sin()).mul(0.03);
  let inside: Node<'float'> = float(0);
  for (const [i, cut] of woundCuts.entries()) {
    const wound = uniform(new Vector4(0, 0, 0, 0)).onObjectUpdate(({ object }) => woundsOf((object as Mesh).geometry)[i]);
    const bit = (name: string) => capBits[capNames.indexOf(name, ownCap)] / capBits[ownCap];
    const shown = mask.bitAnd(cut === 'head' ? uint(bit(cut)) : uint(at.z.lessThan(0).select(bit(`${cut}L`), bit(`${cut}R`)))).notEqual(0);
    const own = shown.and(cut === 'foreArm' || cut === 'shin' || cut === 'hand' ? limb : limb.not()).and(wound.w.greaterThan(0));
    // Multiplied: what is first read inside one arm of a select stays unset in the next.
    inside = inside.max(rest.sub(wound.xyz).length().div(wound.w.max(1e-3)).add(torn).oneMinus().mul(own.select(1, 0)));
  }
  const deep = lost.max(inside.mul(0.6).add(0.4).mul(inside.greaterThan(0).select(1, 0)));
  const meat = mix(vec3(0.13, 0.004, 0.006), vec3(0.42, 0.012, 0.016), deep.smoothstep(0.45, 0.7));
  const bone = inside.smoothstep(0.62, 0.68).mul(inside.smoothstep(0.84, 0.8));
  return { shown: deep.smoothstep(0.4, 0.44), colour: mix(meat, vec3(0.62, 0.36, 0.25), bone) };
}
/** Hip, torso and head come first in the joint order of every resident. */
const trunkJoints = 3;
/** A new shared civilian graph: shaded material, skinned crowd position/normal and the surface masks. */
function newCivilianGraph(
  shading: Materials | undefined,
  doubleSided: boolean,
  initialTexture: DataTexture,
  options: CivilianSurfaceOptions,
) {
  const pose = crowdTextureForDraw(poseTexture(initialTexture), true);
  const n = civilianAttributes(),
    { parts, overlay, grip, eyeGlow, eye, vein, decay } = n;
  const surface = civilianSurface(n, options, shading?.wind ?? time, options.sculpted);
  const { atlas, covered, livingSkin } = surface;
  const instance = mat4(
      attribute('_crowd0', 'vec4'),
      attribute('_crowd1', 'vec4'),
      attribute('_crowd2', 'vec4'),
      attribute('_crowd3', 'vec4'),
    ),
    part = parts.x;
  // Fitted bodies store the cup curl in the alternate stream. Only the
  // selected wrist (-joint index) should close, leaving the free hand open.
  const cup = options.sculpted ? overlay.z.equal(part.negate()).and(overlay.z.lessThan(-1)) : undefined;
  const matrix = skinnedCrowdMatrix(pose, part, overlay.w, options.bindRow, cup);
  const stump = options.sculpted ? cutFlesh(matrix, overlay, part) : undefined;
  if (stump) {
    surface.base = mix(surface.base, stump.colour, stump.shown);
    surface.glow = surface.glow.mul(stump.shown.oneMinus());
  }
  const charred = n.variant.x.greaterThanEqual(1024);
  // Read the panel unconditionally. Sharing it across both arms of a
  // select can scope the WGSL turned flag to the charred branch alone.
  const burn = charred.select(1, 0);
  const capSurface = parts.w.greaterThanEqual(1024);
  const base = surface.base.mul(burn.mul(-0.92).add(1)).add(vec3(0.018, 0.014, 0.012).mul(burn));
  const glow = surface.glow.mul(charred.select(0, 1));
  const material =
    // Painted portraits carry iris emission in the atlas. The legacy vertex mask and
    // night clamp would suppress the lit surface across the entire turned body.
    shading?.shaded(base, glow, options.sculpted ? { livingSkin, turned: eyeGlow.clamp(0, 1) } : { emissiveOnly: eye.mul(eyeGlow), threat: eyeGlow.clamp(0, 1) }) ??
    Object.assign(new MeshLambertNodeMaterial(), { colorNode: base, emissiveNode: glow });
  // E25 night readability: crowd silhouettes take the preset's moonlit rim.
  livingStencil(material);
  if ('figureRim' in material) {
    // Edge light and outline belong to the figure (viewTraits), the graph to all of them: read per draw.
    const own = (object: unknown) => crowdSurfaceBindings.get((object as Mesh).geometry)?.figure;
    material.figureRim.value = 0.25;
    material.figureRim.setGroup(objectGroup).onObjectUpdate(({ object }) => own(object)?.outline ?? 0.25);
    material.figureFill.value = 2;
    material.figureNightLift.value = options.sculpted ? 1 : 0;
    material.figureFillNeutral.value = 1;
    const shared = material.edgeLight.value.clone();
    material.edgeLight.setGroup(objectGroup).onObjectUpdate(({ object }) => own(object)?.edge ?? shared);
  }
  material.side = doubleSided ? DoubleSide : FrontSide;
  const held = cup ? cup.select(1, 0) : grip;
  const alternate = parts.x.equal(3).select(covered.select(1, 0), held);
  const position = mix(positionGeometry, attribute('_gripPosition', 'vec3'), alternate);
  // A skinned vertex is in world bind space. Collapsing hidden crown vertices
  // to zero stretches its seam down to the body origin; discard the surface instead.
  const point = surface.portraitMotion?.position(position) ?? position;
  material.positionNode = instance.mul(matrix.mul(vec4(point, 1))).xyz;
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
    let whole: Node<'bool'> = capSurface.not();
    // The body carries raw ends for its cuts: `overlay.z` above 2 names the cut ones (residentStumps).
    if (options.sculpted) {
      const code = parts.w.round().sub(1024),
        bit = uint(capBits.reduce<Node<'float'>>((found, own, i) => code.equal(i).select(own, found), float(0)));
      whole = whole.or(bit.bitAnd(uint(overlay.z.sub(2).max(0).round())).notEqual(0));
    }
    const visible = whole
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
  options: CivilianSurfaceOptions = { bindRow: 0 },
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
    crowdTextureLayout(initialTexture),
    map && crowdTextureLayout(map),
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
