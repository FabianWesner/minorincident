import { keepBehind } from '../SeeThrough';
import { capBits, ownCap } from '../assets/crowdParts';
import { alphaLooks } from '../../data/alphaLooks';
import { crowdBakeId } from '../crowdModels';
import { eyeLight, infectedPortrait } from '../characters/emotion/infectedSurface';
import { bindFace } from '../characters/facialMotion';
import { irisEmission, portraitColor, portraitSurface, residentColor, wornLabel } from '../characters/portrait';
/** Infected crowd surface color, glow, masking and skinning material assembly. */
import { livingStencil } from '../characters/figureStencil';
import { regionAlpha, crowdRegionOf, crowdRegionTint } from '../characters/crowdRegions';
import { crowdTextureForDraw, crowdTextureLayout, crowdSurfaceBindings, type CrowdFigurePaint } from '../characters/crowdTexture';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { crowdAppearanceColor, crowdHeadwearVisibility } from '../characters/CrowdAppearance';
import {
  Matrix4,
  Vector3,
  DoubleSide,
  FrontSide,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshLambertNodeMaterial,
  StreamDrawUsage,
} from 'three/webgpu';
import {
  Fn,
  time,
  sin,
  varying,
  mix,
  attribute,
  mat4,
  normalGeometry,
  normalView,
  vec2,
  vec3,
  positionGeometry,
  vec4,
  float,
  uint,
  uniform,
  objectGroup,
  cameraViewMatrix,
  luminance,
  screenCoordinate,
  frontFacing,
  texture as sampleTexture,
  uv,
} from 'three/tsl';
import { poseTexture } from '../assets/crowd';
import { PaletteMaterial } from '../PaletteMaterial';
import { assetView } from '../../assets/viewTraits';
import { nightFillVariant } from './materialVariantBudget';
import { CrowdPosePalette } from '../characters/CrowdPosePalette';
import { skinnedCrowdMatrix, skinnedWoundNormal } from '../characters/skinnedCrowd';
import type { Node as TslNode } from 'three/webgpu';
import { dogAsset, BakedBatch, BatchLook, BatchSurface, SurfaceColor, SurfaceGlow, CrowdMaterial } from './shared';
import type { CrowdState } from './CrowdState';
/** Flesh of a cap. An own cap with a negative colour is a raw end of the body's own mesh (markRawEnds), painted in the albedo. */
function capAlbedo(parts: TslNode<'vec4'>, atlas: TslNode<'vec4'>, ownColours: boolean) {
  const own = attribute('color', 'vec3');
  return parts.w.greaterThanEqual(1024 + ownCap).select(own.x.lessThan(0).select(atlas.rgb, own), ownColours ? own : vec3(0.4508, 0.006, 0.0137));
}

/** Wrinkled hide closing over a bare eye ball from above and below, by the lids of the figure's face code
 * (emotion/infected.ts): blinks, squints and the slack face of a dead one. Code 0 is the open resting face. */
/** Skin of the lids, the depth of its wrinkles and how far it darkens into the socket: grey hide of the elephant. */
const lidSkin: Record<string, [number, number, number, number, number]> = { 'inf.elephant': [0.095, 0.04, 0.046, 0.16, 0], 'amb.elephant': [0.24, 0.125, 0.105, 0.04, 0] };
function hideLids(face: TslNode<'float'>, [r, g, b, wrinkles, socket]: (typeof lidSkin)[string]) {
  const code = face.div(512).floor(),
    open = code.lessThan(1).select(1, code.div(16).floor().mod(8).div(3).min(1)),
    ball = varying(normalGeometry),
    edge = open.mul(0.8);
  const shut = ball.y.sub(0.1).abs().smoothstep(edge.sub(0.04), edge.add(0.04)).mul(open.lessThan(0.99).select(1, 0));
  const slit = ball.y.sub(0.1).abs().smoothstep(0, 0.1).mul(0.7).add(0.3);
  return { shut, skin: vec3(r, g, b).mul(ball.y.mul(34).add(ball.x.mul(3)).sin().mul(wrinkles).add(1 - wrinkles)).mul(slit).mul(ball.x.smoothstep(0.1, 0.9).mul(socket).add(1 - socket)) };
}
/** Soft lids round a deep-set ball: an upper one that hangs over it, a lower one, and a shaded rim where the ball meets
 * the socket. They close along a curve, so a shut eye reads as a bulging lid. Skin colour per figure. */
const softLidSkin: Record<string, [number, number, number]> = { 'inf.monkey': [0.62, 0.24, 0.14] };
function softLids(face: TslNode<'float'>, [r, g, b]: [number, number, number], near: boolean) {
  const code = face.div(512).floor(),
    open = code.lessThan(1).select(1, code.div(16).floor().mod(8).div(3).min(1));
  const ball = varying(normalGeometry).normalize(),
    out = ball.z.mul(varying(positionGeometry.z).sign()),
    // The socket opens a little to the side.
    ahead = ball.x.mul(0.93).add(out.mul(0.36)),
    arch = out.mul(out).oneMinus().max(0).sqrt();
  const line = arch.mul(-0.46),
    // At rest the upper lid dips towards the nose.
    upper = mix(line, arch.mul(0.9).add(out.mul(0.09)), open),
    lower = mix(line, arch.mul(-0.98), open);
  const bare = ball.y
    .smoothstep(upper.sub(0.05), upper.add(0.05))
    .oneMinus()
    .mul(ball.y.smoothstep(lower.sub(0.05), lower.add(0.05)))
    .mul(ahead.smoothstep(0.2, 0.3))
    .mul(open.smoothstep(0, 0.25));
  // Lashes shade the slit, folds follow it, and the socket darkens the lid all round.
  const above = ball.y.sub(line),
    slit = above.abs().smoothstep(0, 0.1).mul(0.5).add(0.5),
    fold = above.mul(19).add(out.mul(1.5)).sin().mul(0.07).mul(above.smoothstep(0.1, 0.4)).add(1),
    socket = ahead.smoothstep(0.2, 0.95).mul(0.86).add(0.14);
  // The coarse balls of the far tiers glow whole while open: a rim would eat them up.
  const shut = near ? bare.oneMinus() : bare.oneMinus().mul(open.lessThan(0.99).select(1, 0));
  return { shut, skin: vec3(r, g, b).mul(slit).mul(fold).mul(socket) };
}
/** A living brown eye on a bare ball that looks along `gaze` (right eye; the left one mirrors): it takes the light of the
 * scene instead of glowing. */
const calmEyes: Record<string, [number, number, number]> = { 'amb.elephant': [0.69, 0.1, 0.72] };
function calmEye(gaze: [number, number, number]) {
  const ball = varying(normalGeometry).normalize(),
    out = vec3(ball.x, ball.y, ball.z.abs()),
    turn = out.dot(vec3(...gaze).normalize());
  const iris = turn.smoothstep(0.735, 0.765),
    pupil = turn.smoothstep(0.93, 0.95),
    glint = out.sub(vec3(...gaze).normalize().add(vec3(0.1, 0.17, 0))).length().smoothstep(0.1, 0.15).oneMinus(),
    // The upper lid shades the ball.
    shade = ball.y.smoothstep(0.12, 0.5).mul(0.65).oneMinus();
  const brown = mix(vec3(0.03, 0.009, 0.003), vec3(0.34, 0.115, 0.022), turn.smoothstep(0.735, 0.85).mul(turn.smoothstep(0.9, 0.99).mul(0.5).oneMinus()));
  const white = vec3(0.72, 0.62, 0.55).mul(turn.smoothstep(0.35, 0.85).mul(0.55).add(0.45));
  return mix(mix(mix(white, brown, iris), vec3(0.004, 0.003, 0.003), pupil).mul(shade), vec3(1.6), glint);
}
export class CrowdMaterials {
  constructor(private readonly state: Pick<CrowdState, 'shading' | 'sharedSkinMaterials'>) {}

  /** The batch's instance attributes (`_state`, `_variant`, the dog coat) and the inputs of its surface graph, with the
   * key under which looks share that graph. */
  batchSurface(look: BatchLook, baked: BakedBatch, poses: CrowdPosePalette) {
    const texture = poses.texture;
    const { def, lod, asset, crowd, healthy, human, alpha, regularAlpha, capacity, infectedAtlas } = look;
    const speciesParts = def.id.split('.'),
      [kind, species] = speciesParts;
    const pairedAnimalSurface =
      speciesParts.length === 2 && (kind === 'infected' || kind === 'healthy') && crowd.pairedAnimalSpecies.includes(species);
    const sharedPose = baked.texture ? crowdTextureForDraw(poseTexture(texture), true) : undefined;
    const instanceData = new InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8, 1).setUsage(StreamDrawUsage);
    const tint = new InterleavedBufferAttribute(instanceData, 4, 4);
    // Pack frame, detached leg, gore mask and flash into one slot: WebGL2 guarantees 16 attributes.
    const state = new InterleavedBufferAttribute(instanceData, 4, 0);
    const head = baked.clip.parts.indexOf('head');
    if (human && !healthy && baked.clip.binds && head >= 0)
      bindFace(baked.geometry, crowdBakeId(def), new Matrix4().fromArray(baked.clip.binds, head * 16), lod);
    baked.geometry.setAttribute('_state', state);
    baked.geometry.setAttribute('_variant', tint);
    const feedbackState = attribute('_state', 'vec4'),
      parts = attribute('_parts', 'vec4'),
      variant = attribute('_variant', 'vec4');
    const face = human && !healthy && look.skinAlbedo ? infectedPortrait(variant.w, parts.x, parts.w.lessThan(1024), baked.geometry.hasAttribute('_skin')) : undefined;
    const opacity = feedbackState.w.div(2).floor().div(255).oneMinus();
    const inlineAccessories = baked.geometry.userData.inlineAccessories === true;
    const figureMask = inlineAccessories ? parts.w.mod(128).lessThan(8).select(1, 0) : undefined;
    // Frozen sources keep their original untagged body/head pieces and shadow reception.
    const shadowReceiver = inlineAccessories ? parts.w.greaterThanEqual(128).select(figureMask!.oneMinus(), 1) : undefined;
    // Two identical LOD1 dog surfaces differ only in their authored vertex colors.
    // Keep a default attribute even in scenes that do not load the cream coat.
    const dogPalette = asset === dogAsset && !def.decay && lod === 'lod1';
    if (dogPalette) baked.geometry.setAttribute('_dogCream', baked.geometry.getAttribute('color'));
    // Ordinary human LODs/looks share existing graph path on every level.
    // Bind each draw's pose and atlas below; graph identity must include every
    // branch that changes the surface, including healthy animals and dog coats.
    // Alpha looks/LODs use the same shader layout and bind their own atlas
    // per draw. A new hero look must not build this.state graph during the charge.
    // A level keeps its existing intermediate-band sharing policy.
    const ordinarySurface = regularInfectedModels.some(model => model === asset);
    const sharedAlpha = !!crowd.sharedAlphaSurface && alpha,
      everyLodAlpha = crowd.sharedAlphaSurface === 'every-lod';
    const sharedSurface =
      ((crowd.sharedHumanSurface || ordinarySurface) && infectedAtlas) ||
      pairedAnimalSurface ||
      (sharedAlpha && (everyLodAlpha || lod === 'lod1'));
    // Zoo joint names and atlas widths are data addressed through integer
    // texels. They do not change the skinning graph; each draw binds its rig.
    const rigKey = pairedAnimalSurface ? 'zoo' : baked.clip.parts.join('|');
    // The heavy silhouettes carry their own night fill (set as material uniforms below): they must not borrow another look's shader state.
    const traits = assetView(look.def.id) ?? assetView(asset);
    const nightFill = traits?.nightFill ?? 'plain';
    const fillVariant = nightFillVariant(nightFill, crowd.nightFillVariantBudget);
    const materialKey =
      sharedSurface && baked.texture
        ? `${asset.startsWith('npc.')}:${!!traits?.irisMask}:${!!traits?.paintedTints}:${ownCapColours(traits?.stumpCaps)}:${look.skinAlbedo}:${rigKey}:${pairedAnimalSurface ? asset : poses.bindRow}:${baked.doubleSided}:${inlineAccessories}:${lidSkin[asset] ? asset : softLidSkin[asset] ? asset + (lod === 'lod0') : ''}:${baked.geometry.hasAttribute('_skin')}:${human}:${healthy}:${infectedAtlas}:${dogPalette}:${regularAlpha}:${alphaLooks['inf.mega-alpha'].includes(asset)}:${fillVariant}:${crowdTextureLayout(texture)}:${crowdTextureLayout(baked.texture)}`
        : undefined;
    const edge = traits?.edgeLight;
    const figure: CrowdFigurePaint = {
      edge: edge ? new Vector3(...edge) : defaultEdge,
      dyed: traits?.authoredPaint ? 0 : 1,
      redBalls: traits?.redEyeballs ? 1 : 0,
    };
    return {
      figure,
      pairedAnimalSurface,
      face,
      sharedPose,
      tint,
      state,
      feedbackState,
      parts,
      variant,
      opacity,
      inlineAccessories,
      figureMask,
      shadowReceiver,
      dogPalette,
      sharedAlpha,
      everyLodAlpha,
      materialKey,
    };
  }
  /** The batch material: the shared graph of its key, or a new one (albedo, glow, shading, coverage, skinning). */
  batchMaterial(look: BatchLook, spec: BatchSurface, baked: BakedBatch, poses: CrowdPosePalette) {
    const { materialKey, sharedPose } = spec;
    let sharedSkin = materialKey ? this.state.sharedSkinMaterials.get(materialKey) : undefined;
    let material = sharedSkin?.material,
      surfaceAtlas = sharedSkin?.atlas;
    if (!material) {
      const color = this.surfaceColor(look, spec, baked);
      surfaceAtlas = color.surfaceAtlas;
      const glow = this.surfaceGlow(look, spec, color);
      material = this.surfaceMaterial(look, spec, color, glow);
      this.surfaceMask(material, spec, baked, glow, color, look.healthy);
      // Long bodies reach past the contact circle even after the boom retracts.
      // Keep attacks on her far side and all the pixels outside her silhouette.
      if (look.def.enclosureAnimal) material.maskNode = (material.maskNode as TslNode<'bool'>).and(keepBehind());
      this.surfaceSkinning(material, spec, poses, color);
      if (materialKey && sharedPose && surfaceAtlas) {
        sharedSkin = { material, pose: sharedPose, atlas: surfaceAtlas };
        this.state.sharedSkinMaterials.set(materialKey, sharedSkin);
      }
    }
    return { material, sharedSkin };
  }
  /** The surface albedo: palette and atlas colours, the eye mask and the gorilla's fur. */
  surfaceColor(look: BatchLook, spec: BatchSurface, baked: BakedBatch) {
    const { asset, atlas, healthy, human, textured, infectedAtlas } = look;
    const { pairedAnimalSurface, feedbackState, parts, variant, dogPalette } = spec;
    // The fitted mesh owns its UV layout and base colour. Texture sampling
    // decodes sRGB once. Residents and the flamingo carry the iris in alpha. Other skins have eye geometry.
    if (look.skinAlbedo && baked.texture) return this.paintedSkin(look, spec, baked.texture);
    const paletteColor = textured
      ? parts.y
          .equal(-4)
          .or(parts.y.equal(-5))
          .or(parts.y.lessThanEqual(-10))
          .select(crowdAppearanceColor(true), attribute('color', 'vec3'))
      : dogPalette
        ? variant.x.mod(2).greaterThan(0.5).select(attribute('_dogCream', 'vec3'), attribute('color', 'vec3'))
        : human
          ? crowdAppearanceColor(true)
          : attribute('color', 'vec3');
    const atlasUV = attribute('uv', 'vec2');
    const sourceAtlas =
      atlas && !infectedAtlas
        ? pairedAnimalSurface
          ? crowdTextureForDraw(sampleTexture(atlas, atlasUV))
          : sampleTexture(atlas, atlasUV)
        : undefined;
    const sourceColor = sourceAtlas
      ? paletteColor.mul(mix(vec3(1), sourceAtlas.rgb, parts.y.equal(-4).or(parts.y.equal(-5)).or(parts.y.lessThanEqual(-10)).select(0, 1)))
      : paletteColor;
    // Keep the infected eye swatch out of the lit albedo. A bounded red
    // emitter avoids the pink centres from luminance-normalized swatches.
    // Read channels off the vec4 sample, never off its .rgb view: Tint (Dawn/Metal) fails to
    // lower a chained swizzle (`sample.xyz.x`) and the whole pipeline is dropped (hotfix-16).
    const texelSample = infectedAtlas && baked.texture ? crowdTextureForDraw(sampleTexture(baked.texture, uv())) : undefined;
    const surfaceAtlas = texelSample ?? sourceAtlas;
    const region = texelSample ? crowdRegionOf(texelSample, uv()) : undefined;
    const texel = texelSample ? crowdRegionTint(texelSample.rgb, region!, true) : undefined;
    const capSurface = parts.w.greaterThanEqual(1024);
    const surface = texel
      ? mix(
          sourceColor,
          texel.pow(0.85).mul(mix(vec3(1), sourceColor, 0.08)),
          parts.y.equal(-4).or(parts.y.equal(-5)).or(parts.y.lessThanEqual(-10)).select(0, parts.w.mod(128).lessThan(8).select(1, 0)),
        )
      : sourceColor;
    // The approved atlas has bright orange/red eye paint. Restrict the mask to the head,
    // so the red tie and blood never emit. White teeth and pale skin fail the saturation gate.
    const albedo = capSurface.select(vec3(0.4508, 0.006, 0.0137), surface);
    const eyeDisc = parts.z.greaterThan(1.5);
    // Sculpted eyes carry the vertex-paint tag and have no disc UVs.
    // Only the atlas billboards need the circular cutout.
    const eyeRadius = parts.y.equal(-10).select(0, uv().sub(0.5).mul(2).length());
    const eye = texelSample
      ? eyeDisc
          .or(
            texelSample.r
              .greaterThan(0.5)
              .and(texelSample.g.lessThan(texelSample.r.mul(0.65)))
              .and(texelSample.b.lessThan(0.2))
              .and(parts.z.greaterThan(0.5)),
          )
          .select(1, 0)
      : healthy
        ? parts.z.min(1).mul(feedbackState.z)
        : parts.z.min(1);
    const animal = asset.replace(/^inf\./, '').replace(/^infected\./, '');
    // The baked colours retain their blue-grey/white identity under the game's
    // cool key: trade some directional light for a small neutral cloth bounce.
    const authoredBase = healthy
      ? mix(albedo, vec3(0.26, 0.3, 0.22), feedbackState.z.mul(0.4))
      : mix(infectedAtlas ? albedo.mul(0.65) : albedo, vec3(0), eye);
    return { albedo, base: authoredBase, eye, eyeDisc, eyeRadius, capSurface, animal, surfaceAtlas };
  }
  /** The albedo of a figure with its own painted atlas: tints, portrait, limb caps, lids and calm eyes. */
  private paintedSkin(look: BatchLook, spec: BatchSurface, texture: NonNullable<BakedBatch['texture']>) {
    const { asset, healthy, human } = look;
    const { parts, variant } = spec;
    const resident = asset.startsWith('npc.');
    const panel = resident ? uv().mul(vec2(1, 0.5)).add(vec2(0, 0.5)) : uv();
    const surfaceAtlas = crowdTextureForDraw(sampleTexture(texture, panel));
    const mask = regionAlpha(surfaceAtlas, panel);
    const surface = portraitSurface(surfaceAtlas, panel);
    const capSurface = parts.w.greaterThanEqual(1024);
    // The scripted boss owns its painted skin, boots and blood. The crowd
    // pallor mask also covers its fists and would bleach the authored albedo.
    const dyed =
      human && !healthy && !alphaLooks['inf.mega-alpha'].includes(asset)
        ? mix(
            surfaceAtlas.rgb,
            resident
              ? residentColor(surface.rgb, mask, variant, float(1), surface)
              : portraitColor(
                  surface.rgb,
                  mask,
                  variant,
                  surface.coverage,
                  (assetView(look.def.id) ?? assetView(asset))?.paintedTints,
                ),
            perDraw(spec, 'dyed'),
          )
        : surfaceAtlas.rgb;
    const original = resident || assetView(asset)?.irisMask ? irisEmission(mask) : parts.z.min(1);
    const portrait = spec.face?.paint(dyed, original);
    const ownColours = ownCapColours((assetView(look.def.id) ?? assetView(asset))?.stumpCaps);
    // Stored together: the paint read once inside the select and again for the glow was in the shader three times.
    const face = portrait && Fn(() => {
      // Both before the choice: a colour first read inside one arm of a select stays unset (black) in the other.
      const own = dyed.toVar(),
        moving = portrait.toVar();
      const paint = (resident ? wornLabel(mask).select(vec4(own, 0), moving) : moving).toVar();
      return vec4(capSurface.select(capAlbedo(parts, surfaceAtlas, ownColours), paint.rgb), paint.w);
    })();
    const albedo = face?.rgb ?? capSurface.select(capAlbedo(parts, surfaceAtlas, ownColours), dyed);
    const lids = lidSkin[asset] ? hideLids(variant.w, lidSkin[asset]) : softLidSkin[asset] ? softLids(variant.w, softLidSkin[asset], look.lod === 'lod0') : undefined;
    const ball = face?.w ?? original,
      eye = lids ? ball.mul(lids.shut.oneMinus()) : ball;
    // The balls of a head without a live face (a severed one) are dark: their own patch of the atlas is unpainted.
    const bare = spec.face ? ball.max(spec.face.code.lessThan(0.5).select(original, 0)) : ball;
    const painted = albedo.mul(bare.min(1).oneMinus()),
      calm = calmEyes[asset] && calmEye(calmEyes[asset]);
    return {
      albedo,
      base: lids ? painted.add(mix(calm ?? vec3(0), lids.skin, lids.shut).mul(ball)) : painted,
      eye: calm ? float(0) : eye,
      eyeDisc: parts.z.greaterThan(1.5),
      eyeRadius: float(0),
      capSurface,
      animal: asset,
      surfaceAtlas,
    };
  }
  /** Emission: burning eyes, the hue-keeping night fill, the hit flash and the charred look. */
  surfaceGlow(look: BatchLook, spec: BatchSurface, { albedo, base, eye, eyeDisc, eyeRadius, animal }: SurfaceColor) {
    const { def, healthy, regularAlpha, enclosureBoss, infectedAtlas } = look;
    const { feedbackState, variant, figureMask } = spec;
    const emission = healthy
      ? attribute('color', 'vec3')
          .div(luminance(attribute('color', 'vec3')).max(0.25))
          .mul(1.2)
      : infectedAtlas
        ? vec3(1, 0.04373, 0.02843)
            .mul(eyeDisc.select(eyeRadius.smoothstep(1, 0.15).mul(3).add(3), 3))
            .mul(regularAlpha ? 2 : 1)
        : vec3(3, 0.25, 0.22).mul(enclosureBoss ? 2 : 1);
    // Alpha eyes burn twice as bright as an ordinary infected's (night-readable 'this.state one is tough' cue).
    // alpha-white: the hit flash brightens the figure's own colours (glow ~ albedo x strength, about x2 on a
    // night-lit body at the 0.45 peak), easing off on pale swatches (bone, teeth) so they do not clip to white.
    // A flat white add (0.45 on every channel, then bloom) turned the dark Alpha into a grey-white mass; any
    // white constant still dominates its near-black albedo.
    // Alphas have authored bruised skin and dark outfits. The ordinary crowd's
    // additive atlas/figure fills washed those swatches pale lavender at night.
    // Zoo animal bosses (tan lion/lioness, pink flamingo) read grey-blue at night: lift their own hue as a
    // luminance-normalised fill so the coat colour survives the cool key at zoom 1.5.
    // Keep a luminance-normalised coat hue; the material key preserves each species
    // when its night fill and fur response differ.
    const coatLum = luminance(albedo).max(0.2);
    const animalHue = mix(vec3(luminance(albedo)), albedo, 1.5)
      .max(0)
      .div(coatLum);
    // Keep species identity without washing out the coat's directional shading. Dark gorillas
    // need no flat bounce; the zebra's white stripes already read under moonlight, while the
    // tan cats retain a smaller hue-preserving lift for low quality's simpler lighting.
    const animalFill = animal === 'lion' || animal === 'lioness' ? 0.1 : animal === 'zebra' ? 0.025 : animal === 'gorilla' ? 0.015 : 0.12;
    const atlasFill = enclosureBoss
      ? animalHue.mul(animalFill).mul(eye.oneMinus())
      : healthy && def.enclosureAnimal
        ? animalHue.mul(0.12)
        : infectedAtlas
          ? albedo.mul(regularAlpha ? 0.04 : 0.18).mul(eye.oneMinus())
          : vec3(0);
    // Preserve the difference between fur, muzzle and knuckles even
    // when successive hits keep an animal in its flash state.
    const impact = enclosureBoss ? base.mul(1.35).add(vec3(0.078, 0.049, 0.036)) : vec3(0.6, 0.54, 0.48);
    const flashValue = feedbackState.w.mod(2),
      bossFlash = flashValue.sub(1).max(0);
    const charred = variant.x.greaterThanEqual(1024);
    // Warm edge on sculpted human silhouettes. Reuse the paint and eye tags.
    const facing = normalView.z.abs().clamp(0, 1);
    const edge = vec3(0.82, 0.26, 0.07).mul(facing.oneMinus().pow(2));
    const portrait = albedo.mul(vec3(0.48, 0.39, 0.36)).add(edge);
    const iris = vec3(3.2, 1.6, 1.1).mul(facing.smoothstep(0.73, 0.97));
    const bounce = look.human && !healthy ? spec.parts.y.lessThanEqual(-10).select(mix(portrait, iris, eye), vec3(0)) : vec3(0);
    // The fitted eyes are tiny ellipsoids. Use their interpolated bind normals
    // to keep a circular iris and catchlight anchored as the head turns.
    const lens = varying(normalGeometry.yz).mul(vec2(1, 1.05));
    const radius = lens.length();
    const ring = radius.smoothstep(0.1, 0.26).mul(radius.smoothstep(0.42, 0.79).oneMinus());
    const glint = lens.sub(vec2(0.21, -0.15)).length().smoothstep(0.03, 0.16).oneMinus();
    const irisPaint = vec3(0.095, 0.003, 0.006)
      .add(vec3(2.8, 0.046, 0.012).mul(ring))
      .add(vec3(2.5, 1.65, 0.8).mul(glint));
    // Whole red balls without an iris: a hot core that falls off to a dark rim.
    const ball = mix(vec3(0.16, 0.001, 0.002), vec3(1.9, 0.004, 0.006), facing.smoothstep(0.3, 0.86)).add(
      vec3(0.9, 0.24, 0.17).mul(facing.smoothstep(0.86, 0.99)),
    );
    const drawnIris = eyeDisc.select(irisPaint, mix(vec3(0.36, 0.004, 0.002), vec3(2.4, 0.05, 0.018), facing.smoothstep(0.24, 0.88)));
    const pupil = mix(drawnIris, ball, perDraw(spec, 'redBalls'));
    const glow = (
      look.skinAlbedo
        ? pupil.mul(
            sin((this.state.shading?.wind ?? time).mul(13).add(spec.variant.w.mod(512)))
              .mul(0.13)
              .add(0.95),
          )
        : emission
    )
      .mul(spec.face ? eye : eye.mul(eyeLight(variant.w)))
      .add(look.skinAlbedo ? vec3(0) : atlasFill.add(bounce))
      .add(
        flashValue
          .lessThan(1)
          .select(flashValue, 0)
          .mul(base.mul(base.oneMinus().mul(1.1)))
          .add(impact.mul(bossFlash))
          .mul(figureMask ?? 1),
      )
      .mul(charred.select(0, 1));
    // No select: what is first read inside one of its branches is written out again for the glow.
    const charredBase = mix(base, vec3(0.025, 0.023, 0.019), charred.select(1, 0));
    return { glow, charred, charredBase };
  }
  /** The lit material with its moonlit rim and the night-fill uniforms of heavy looks, Alphas and zoo bosses. */
  surfaceMaterial(look: BatchLook, spec: BatchSurface, { eye }: SurfaceColor, { glow, charred, charredBase }: SurfaceGlow) {
    const { asset, healthy, human, regularAlpha, enclosureBoss } = look;
    const { figureMask, shadowReceiver } = spec;
    const material =
      this.state.shading?.shaded(charredBase, glow, {
        // Fitted albedos already remove the iris in surfaceColor. As in the
        // civilian batch, keep the legacy eye and threat masks off that surface.
        emissiveOnly: healthy || look.skinAlbedo ? undefined : eye.mul(charred.select(0, 1)),
        figureMask,
        shadowReceiver,
        // Leave room for the pale cheeks and enamel above the night body clamp.
        threat: healthy || look.skinAlbedo ? undefined : human ? spec.parts.y.lessThanEqual(-10).select(0.61, 1) : float(1),
      }) ?? Object.assign(new MeshLambertNodeMaterial({ vertexColors: false }), { colorNode: charredBase, emissiveNode: glow });
    // E25 night readability: crowd silhouettes take the preset's moonlit rim.
    livingStencil(material);
    if (material instanceof PaletteMaterial) {
      material.edgeLight.value.copy(spec.figure.edge);
      if (spec.materialKey)
        material.edgeLight.setGroup(objectGroup).onObjectUpdate(({ object }) => figureOf(object)?.edge ?? spec.figure.edge);
    }
    // Alphas carry a stronger moonlit outline than the crowd, so the bigger silhouette reads at night.
    // Broad football armor panels lose their directional shading under full moon fill (s35-l10stack).
    if (material instanceof PaletteMaterial && look.skinAlbedo && human) {
      material.figureRim.value = 0.25;
      material.figureShine.value = (assetView(look.def.id) ?? assetView(asset))?.paintedTints ? 0.05 : 1;
      material.figureFill.value = 2;
      material.figureNightLift.value = 1;
      material.figureFillNeutral.value = 1;
    }
    // Animals keep their moonlit planes: just enough bounce to part the dark coats from the ground.
    if (material instanceof PaletteMaterial && look.skinAlbedo && !human && !healthy) {
      material.figureNightLift.value = 0.5;
      material.figureFillNeutral.value = 1;
    }
    if (material instanceof PaletteMaterial && !look.skinAlbedo) {
      const nightFill = assetView(asset)?.nightFill,
        nightHeavy = nightFill !== undefined;
      material.animalNightRead.value = enclosureBoss ? 1 : 0;
      material.figureRim.value = enclosureBoss ? 2 : regularAlpha ? 0.7 : 0.25;
      material.figureFillNeutral.value = enclosureBoss || (human && !healthy && !regularAlpha) ? 1 : 0;
      material.figureFill.value = enclosureBoss
        ? 0.08
        : regularAlpha || nightFill === 'armored'
          ? 0.25
          : nightHeavy
            ? 0.55
            : human && !healthy
              ? 0.25
              : 1;
    }
    return material;
  }
  /** Coverage: the screen-door fade, the fire crumble, inline accessories, the eye discs and the face sides. */
  surfaceMask(
    material: CrowdMaterial,
    spec: BatchSurface,
    baked: BakedBatch,
    { charred }: SurfaceGlow,
    { eyeDisc, eyeRadius }: SurfaceColor,
    healthy: boolean,
  ): void {
    const { feedbackState, parts, opacity, inlineAccessories } = spec;
    // The Alpha-sized Mega retains its silhouette at contact, like a regular Alpha.
    // Instances cannot be sorted independently in the transparent render list.
    // A shared 4x4 screen-door threshold keeps every surface of a corpse at
    // a pixel together, unlike a 3D hash that exposes its deeper body parts.
    // Living actors keep every pixel; discarded pixels never write depth.
    const pixel = screenCoordinate.xy.floor();
    const bayer2 = (p: typeof pixel) => p.x.mod(2).mul(2).add(p.y.mod(2).mul(3)).mod(4);
    const threshold = bayer2(pixel)
      .mul(4)
      .add(bayer2(pixel.div(2).floor()))
      .add(0.5)
      .div(16);
    // Fire deaths lose irregular model-space chunks as they sink. The
    // ordinary fade keeps its stable screen-door coverage.
    const cell = positionGeometry.mul(5).floor();
    const crumbleThreshold = cell.x.mul(12.9898).add(cell.y.mul(78.233)).add(cell.z.mul(37.719)).sin().mul(43758.5453).fract();
    const coverage = opacity.greaterThan(charred.select(crumbleThreshold, threshold));
    const livingMask = inlineAccessories ? coverage.and(frontFacing.or(parts.w.mod(128).lessThan(8))) : coverage;
    material.maskNode = livingMask;
    if (baked.texture) {
      const discMask = eyeDisc
        .not()
        .or(eyeRadius.lessThanEqual(1).and(healthy ? feedbackState.z.greaterThan(0.01) : float(1).greaterThan(0)));
      material.userData.frozenSurfaceMask = discMask;
      // The sculpted eye ovals are separate shells. Leave only the fitted
      // socket visible while its aperture is being painted on the skull. A self-painted face keeps its eyeballs.
      const show = spec.face ? eyeDisc.not().or(spec.face.code.lessThan(0.5)).or(spec.face.eyeballs) : undefined;
      material.maskNode = livingMask.and(show ? discMask.and(show) : discMask);
    }
    material.depthTest = material.depthWrite = true;
    material.side = baked.doubleSided ? DoubleSide : FrontSide;
  }
  /** GPU skinning from the pose atlas (bind row per zoo draw), limb and cap cuts, headwear and per-vertex normals. */
  surfaceSkinning(material: CrowdMaterial, spec: BatchSurface, poses: CrowdPosePalette, { capSurface }: SurfaceColor): void {
    const texture = poses.texture;
    const { pairedAnimalSurface, sharedPose, feedbackState, parts } = spec;
    // Bind rows depend on batch capacity, not shader structure. Zoo
    // draws select their own row through the same object update as textures.
    const bindRow = pairedAnimalSurface
      ? uniform(poses.bindRow).onObjectUpdate(({ object }) => crowdSurfaceBindings.get((object as Mesh).geometry)?.bindRow ?? poses.bindRow)
      : poses.bindRow;
    const matrix: TslNode<'mat4'> = skinnedCrowdMatrix(sharedPose ?? texture, parts.x, feedbackState.x, bindRow);
    const column = (offset: number) => attribute(`_crowd${offset / 4}`, 'vec4');
    const instance = mat4(column(0), column(4), column(8), column(12));
    const point = spec.face?.position(positionGeometry) ?? positionGeometry;
    material.positionNode = instance.mul(matrix.mul(vec4(point, 1))).xyz;
    {
      const cut = uint(feedbackState.z).bitOr(uint(feedbackState.y.greaterThan(0.5).select(4, 0)));
      const triangle = varying(uint(attribute('_skin', 'vec4').w.floor()), 'crowdTriangleCut');
      const capIndex = parts.w.round().sub(1024);
      const capBit = uint(capBits.reduce<TslNode<'float'>>((bit, own, i) => capIndex.equal(i).select(own, bit), float(0)));
      const retained = capSurface.select(capBit.bitAnd(cut).notEqual(0), triangle.bitAnd(cut).equal(0));
      material.maskNode = (material.maskNode as TslNode<'bool'>).and(retained).and(crowdHeadwearVisibility().greaterThan(0.5));
    }
    // Skinned bodies: the joint ids and weights vary inside a seam triangle. Evaluate the normal per vertex (a fragment-stage
    // normalNode would interpolate packed joint ids into unrelated or out-of-range atlas rows: NaN normals, black bloom blocks).
    const normal = instance.mul(matrix.mul(vec4(normalGeometry, 0))).xyz.transformDirection(cameraViewMatrix);
    material.normalNode = skinnedWoundNormal(varying(normal, 'skinnedCrowdNormal'));
  }
}

const defaultEdge = new Vector3(1, 0.68, 0.34);
const figureOf = (object: unknown) => crowdSurfaceBindings.get((object as Mesh).geometry)?.figure;
/** A figure's own value: a constant of its own material, or read per draw where looks share one. */
const perDraw = ({ figure, materialKey }: BatchSurface, key: 'dyed' | 'redBalls') =>
  materialKey ? uniform(figure[key]).onObjectUpdate(({ object }) => figureOf(object)?.[key] ?? figure[key]) : float(figure[key]);

/** The figure's stump caps carry their own paint instead of the crowd's plain red. */
const ownCapColours = (caps: unknown) => caps === 'joints' || caps === 'painted';
