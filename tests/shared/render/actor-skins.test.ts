import { CrowdFigures } from '../../../src/render/crowd/CrowdFigures';
import { CrowdState } from '../../../src/render/crowd/CrowdState';
import type { CrowdServices } from '../../../src/render/crowd/CrowdServices';
import { creamDogAsset, dogAsset, type Batch, type CrowdFigure } from '../../../src/render/crowd/shared';
import { alphaLooks } from '../../../src/data/alphaLooks';
import { courierSkinHeight, heroineStandingHeight, infectedScale } from '../../../src/render/npc/figureHeight';
import { albedoUrl } from '../../../src/render/assets/figureAlbedo';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import type { EntitySnapshot } from '../../../src/sim/world/types';
import { resolveCrowdAppearance } from '../../../src/render/characters/CrowdAppearance';
import { crowdModelOf } from '../../../src/render/npc/civilian/shared';
import { crowdBakeId, crowdBakeVariants, crowdSkinName, crowdVariant, outfitRigs, usesCivilianBody } from '../../../src/render/crowdModels';
import bakes from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { afterAll, expect, test } from 'vitest';
import { AnimationClip, AnimationMixer, Box3, BoxGeometry, Group, Matrix4, Mesh, type SkinnedMesh, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { AssetRegistry } from '../../../src/render/assets/registry';
import { infectedDefinitions } from '../../../src/data/infected';
import { survivor } from '../../../src/data/survivor';
import { CourierLocomotion } from '../../../src/render/characters/CourierLocomotion';
import { CourierGroundContacts } from '../../../src/render/characters/CourierGroundContacts';
import { shots } from '../../../src/render/characters/motion/ranged';
import { strikes } from '../../../src/render/characters/motion/strike';
import { reactions } from '../../../src/render/characters/motion/impact';
import { travel } from '../../../src/render/characters/motion/travel';
import { QuadrupedAnimator } from '../../../src/render/characters/QuadrupedAnimator';
import { dogClip, dogTimings } from '../../../src/render/characters/motion/dogs';
import { movementClip } from '../../../src/render/characters/motion/pose';
import { disposeCharacter, resolveRig } from '../../../src/render/characters/rig';
import { poseBounds } from '../../../src/render/characters/poseBounds';
import { assetView } from '../../../src/assets/viewTraits';
import { framesPerClip, infectedClips } from '../../../src/render/characters/crowdClipNames';
import { paintedFace } from '../../helpers/paintedFace';
import { readWebp } from '../../helpers/webp';
import { arrangeOutfit, displayTier, tierGearOf } from '../../../src/render/characters/wardrobe';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const registry = new AssetRegistry(
  event => {
    throw Error(JSON.stringify(event));
  },
  {
    load: async url => (await loader.parseAsync(new Uint8Array(readFileSync('public' + url)).buffer, '')).scene,
  },
);
afterAll(() => registry.dispose());

test('Crowd detail checks include visible equipment and ignore hidden pose meshes', async () => {
  const calls: string[] = [];
  const def = {
    ...registry.definition('npc.national-guard'),
    dimensions: { x: 1, y: 2, z: 1, tolerance: 0.01 },
    requiredNodes: [],
    animatedNodes: [],
    sockets: [],
  };
  const assets = new AssetRegistry(
    event => {
      throw Error(event.reason);
    },
    {
      manifest: [def],
      load: async url => {
        calls.push(url);
        const group = new Group();
        const body = new Mesh(new BoxGeometry(0.7, 2, 1));
        body.name = 'skin_body';
        const pack = new Mesh(new BoxGeometry(1, 1, 1));
        const spare = new Mesh(new BoxGeometry(4, 4, 4));
        spare.userData.hidden = true;
        group.add(body, pack, spare);
        return group;
      },
    },
  );
  try {
    await assets.loadAsset(def.id, 'lod2');
    expect(calls).toEqual(['/' + def.lods!.lod2!.replace(/^public\//, '')]);
  } finally {
    assets.dispose();
  }
});

test('Both courier variants and pet skeletons take every authored track without missing or non-finite frames', async () => {
  for (const id of ['courier', 'courier-male', 'corgi', 'hound-black', 'courier.trellis', 'courier-male.trellis', 'corgi.trellis']) {
    const scene = await registry.loadSkin(id, 'lod2');
    const clips = id.startsWith('courier')
      ? Object.entries({ ...strikes, ...shots, ...travel, ...reactions }).map(([name, sample]) => movementClip(scene, name, 1, sample))
      : Object.keys(dogTimings).map(k => dogClip(scene, k));
    for (const clip of clips) {
      expect(clip.validate(), clip.name).toBe(true);
      for (const track of clip.tracks) {
        expect(track.values.every(Number.isFinite), clip.name + '.' + track.name).toBe(true);
        if (!scene.getObjectByName(track.name.split('.')[0])) throw Error(track.name);
      }
    }
    disposeCharacter(scene);
  }
});

test('accelerating never outruns the steady stride and a brief pause preserves the lead foot', async () => {
  const model = await registry.loadSkin('courier', 'lod1');
  const rig = resolveRig(model, courierSkinHeight);
  const mixer = new AnimationMixer(rig.root);
  const actions = new Map(Object.keys(travel).map(name => [name, mixer.clipAction(new AnimationClip(name, 1, []))]));
  const gait = new CourierLocomotion(rig.root, actions, { walk: 1, run: 1.5 }, new CourierGroundContacts(rig));
  let time = 0;
  function advance(speed: number) {
    time += 1 / 60;
    gait.select(speed, time, 0, 'idle');
    const before = gait.phase;
    gait.blend(speed, 1 / 60, time, true, 0, 0.2);
    return (gait.phase - before + 1) % 1;
  }
  for (let i = 0; i < 30; i++) advance(survivor.walkSpeed);
  const first = advance(survivor.speed);
  for (let i = 0; i < 30; i++) advance(survivor.speed);
  const steady = advance(survivor.speed);
  expect(first).toBeCloseTo(steady);
  const stance = gait.phase;
  advance(0);
  advance(survivor.speed);
  expect(gait.phase).toBeCloseTo((stance + steady) % 1);
  disposeCharacter(model);
});

test('Fallback survivors and live couriers bind gear to their own skin on every LOD', async () => {
  for (const id of ['survivor-female', 'survivor-male', 'courier.trellis', 'courier-male.trellis']) {
    let previous = Infinity;
    for (let i = 0; i < 3; i++) {
      const root = await registry.loadSkin(id, (['lod0', 'lod1', 'lod2'] as const)[i]);
      const mesh = root.getObjectByName('skin_body') as SkinnedMesh;
      const rig = resolveRig(root, courierSkinHeight);
      expect(rig.weaponSocketL.parent).toBe(rig.handL);
      const roles = mesh.geometry.getAttribute('_role');
      const index = mesh.geometry.index!;
      const tris = index.count / 3;
      expect(tris).toBeLessThan(previous);
      previous = tris;
      arrangeOutfit(mesh);
      const gear = tierGearOf(root);
      expect(gear?.mesh).toBe(mesh);
      const whole = index.array.slice();
      let count = 0;
      for (let tier = 0; tier <= 4; tier++) {
        displayTier(gear, tier);
        expect(mesh.visible).toBe(true);
        const last = mesh.geometry.drawRange.count;
        expect(last).toBeGreaterThan(count);
        expect(index.array.slice(count, last).every(v => roles.getX(v) === tier)).toBe(true);
        displayTier(gear, tier, true);
        const arms = mesh.geometry.drawRange.count;
        expect(arms).toBeGreaterThan(0);
        expect(arms).toBeLessThan(last);
        expect(index.array.slice(0, arms).every(v => roles.getX(v) <= tier)).toBe(true);
        displayTier(gear, tier);
        expect(index.array.every((v, j) => v === whole[j])).toBe(true);
        count = last;
      }
      expect(count).toBe(index.count);
      displayTier(gear, 0);
      expect(mesh.geometry.drawRange.count).toBeLessThan(count);
      expect(new Box3().setFromObject(root).min.y).toBeCloseTo(0, 2);
      disposeCharacter(root);
    }
  }
});
test('Both falling survivors keep the exact skinned bounds on every LOD', async () => {
  for (const variant of ['female', 'male'])
    for (const lod of [0, 1, 2]) {
      const root = await registry.loadSkin('survivor-' + variant, (['lod0', 'lod1', 'lod2'] as const)[lod]);
      const mesh = root.getObjectByName('skin_body') as SkinnedMesh;
      const hip = root.getObjectByName('hip')!;
      const arm = root.getObjectByName('handL')!;
      root.position.set(-11, 0.07, 17);
      root.rotation.y = 0.78;
      root.scale.setScalar(1.13);
      for (const angle of [0, -0.32, -1.47, 1.31]) {
        hip.rotation.z = angle;
        arm.rotation.y = angle * 0.56;
        root.updateMatrixWorld(true);
        mesh.computeBoundingBox();
        const original = mesh.boundingBox!.clone();
        mesh.boundingBox.makeEmpty();
        poseBounds(mesh);
        expect(mesh.boundingBox).toEqual(original);
      }
      disposeCharacter(root);
    }
});

test('A requested infected model wins over automatic dressing while a turned resident keeps their identity', () => {
  const native = { id: 7, archetype: 'infected.runner', infected: { model: 'inf.jogger' } } as EntitySnapshot;
  const appearance: NonNullable<EntitySnapshot['appearance']> = {
    entityId: 7,
    asset: 'npc.civilian-man-a',
    accessories: [],
    tint: '#ffffff',
    handProp: null,
    tier: 'average',
  };
  const dressed = { ...native, appearance: { ...appearance, bornInfected: true } };
  const turned = { ...native, appearance };
  for (const actor of [dressed, native]) {
    expect(crowdVariant(actor)).toBe('inf.jogger');
    expect(resolveCrowdAppearance(actor).model).toBe('inf.jogger');
    expect(usesCivilianBody(actor)).toBe(false);
    expect(crowdModelOf(actor)).toBeNull();
  }
  expect(usesCivilianBody(turned)).toBe(true);
  expect(crowdModelOf(turned)).toBe(appearance.asset);
  expect(crowdVariant(turned)).toBe(appearance.asset);
});

test('A scripted Mega retains its variant alongside a charging dog, including after a preview override', () => {
  const boss = { id: 20, archetype: 'infected.alpha', infected: { variant: 'inf.mega-alpha' } } as EntitySnapshot;
  const dog = { id: 147, archetype: 'infected.dog', infected: { model: dogAsset } } as EntitySnapshot;
  const preview = { ...boss, infected: { ...boss.infected!, model: 'inf.alpha' } };
  expect(crowdVariant(preview)).toBe('inf.alpha');
  for (const actor of [boss, dog]) {
    const expected = actor === boss ? 'inf.mega-alpha' : dogAsset;
    expect(crowdVariant(actor)).toBe(expected);
    expect(resolveCrowdAppearance(actor).model).toBe(expected);
    expect(usesCivilianBody(actor)).toBe(false);
  }
});

function deliveredBake(key: string) {
  const bytes = gunzipSync(readFileSync('public' + bakes[key as keyof typeof bakes]));
  return decodeCivilianBake(Uint8Array.from(bytes).buffer);
}
/** Approved standing heights as a share of the height class, where a figure is not simply as tall as its class: high hair,
 * hats and hunched backs count towards the silhouette. */
const approvedHeights: Record<string, number> = {
  // A small head sits deep between the raised shoulders. His head joint, the height shots go to, is that of the class.
  'inf.alpha': 0.8754,
  'inf.alpha-fire': 1.0055,
  'inf.alpha-hoodie': 1.0239,
  'inf.alpha-suit': 1.0661,
  'inf.alpha-worker': 0.9935,
  'inf.armored-football': 1.0233,
  'inf.baseball-cap': 1.0052,
  'inf.bathrobe-neighbor': 0.9701,
  'inf.bbq-dad': 0.9622,
  'inf.bloated': 1.0302,
  'inf.brute': 0.9591,
  'inf.butcher': 1.027,
  'inf.cashier': 1.0147,
  'inf.college-student': 1.0413,
  'inf.construction-worker': 1.0535,
  'inf.delivery-driver': 0.9697,
  'inf.firefighter': 0.9822,
  'inf.hazmat': 0.9912,
  'inf.jogger': 1.0824,
  'inf.nurse': 1.0114,
  'inf.riot-cop': 1.005,
  'inf.screamer': 1.013,
  'inf.skater': 1.0173,
  'inf.suburban-mom': 1.0181,
  'inf.teen-skater': 1.0071,
};

test('Infected bodies retain their approved standing height and matching UVs and albedos at every tier', () => {
  const animals = new Set(infectedDefinitions.filter(def => def.enclosureAnimal).map(def => def.asset));
  const sources = Object.keys(bakes).filter(key => key.startsWith('inf.') && key.endsWith(':infected'));
  expect(sources.length).toBeGreaterThan(0);
  const full = new Map<string, { height: number; shoulder: number }>();
  for (const key of sources.sort()) {
    const [id, lod] = key.split(':');
    const skin = registry.definition('skin.' + id);
    const maps = skin.skinAlbedo;
    const map = maps?.[lod as keyof NonNullable<typeof maps>];
    if (!map) throw new Error('Missing fitted albedo for ' + key);
    for (const tier of ['high', 'low'] as const) {
      expect(existsSync('public' + albedoUrl(map, tier)), key).toBe(true);
    }
    const { geometry, clip } = deliveredBake(key);
    expect(geometry.getAttribute('uv')?.count, key).toBe(geometry.getAttribute('position').count);
    if (!animals.has(id) && !id.startsWith('inf.dog') && id !== 'inf.crawler') {
      geometry.computeBoundingBox();
      const bounds = geometry.boundingBox!,
        scale = infectedScale(id, skin.dimensions.y);
      const ratio = alphaLooks['inf.mega-alpha'].includes(id) ? 1.5 : alphaLooks['inf.alpha'].includes(id) ? 1.1 : 1;
      const height = (scale * (bounds.max.y - bounds.min.y)) / (ratio * heroineStandingHeight);
      const joint = (name: string) =>
        new Vector3().setFromMatrixPosition(new Matrix4().fromArray(clip.binds!, clip.parts.indexOf(name) * 16).invert()).y;
      const shoulder = scale * (joint('armL') - joint('footL'));
      if (lod === 'lod0') {
        full.set(id, { height, shoulder });
        expect(Math.abs(height / (approvedHeights[id] ?? 1) - 1), key).toBeLessThan(0.005);
      } else {
        // Reduced geometry loses small crown and sole details: 3 %. Thin locks may go altogether, but only on the same
        // skeleton, so a figure still cannot grow or shrink through a LOD change.
        const own = full.get(id)!;
        const lost = Math.min(Math.abs(height - 1), Math.abs(height / own.height - 1));
        const sameSkeleton = Math.abs(shoulder / own.shoulder - 1) < 0.005;
        // The jogger loses 3.04 % with the tips of her tied-up hair, the highest of all figures, on a reduced rig.
        expect(lost, key).toBeLessThan(sameSkeleton ? 0.06 : id === 'inf.jogger' ? 0.031 : 0.03);
      }
    }
    geometry.dispose();
  }
});

test('A turning resident retains the fitted body and shows infected skin at every delivered tier', () => {
  const keys = Object.keys(bakes).filter(key => key.startsWith('npc.') && key.endsWith(':infected'));
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    const [id, lod] = key.split(':');
    const skin = 'skin.' + crowdSkinName(id);
    expect(registry.has(skin), key).toBe(true);
    const { geometry, clip } = deliveredBake(key);
    expect(geometry.userData.sculptedCrown, key).toBe(true);
    // Either the shader tints the marked skin, or the lower half of the map paints the turned skin itself.
    if (!geometry.getAttribute('_shirt').array.includes(-31)) {
      const map = registry.definition(skin).skinAlbedo![lod as 'lod0'],
        { uv, _part_index: part } = geometry.attributes;
      const hands = ['handL', 'handR'].map(name => clip.parts.indexOf(name));
      for (const tier of ['high', 'low'] as const) {
        const texture = readWebp('public' + albedoUrl(map, tier));
        const green = (turned: boolean) => {
          let count = 0,
            all = 0;
          for (let i = 0; i < uv.count; i++) {
            if (!hands.includes(part.getX(i))) continue;
            const [r, g, b] = texture.at(uv.getX(i), uv.getY(i) / 2 + (turned ? 0.5 : 0));
            all++;
            if (g > 1.08 * r && g > 1.08 * b) count++;
          }
          return count / all;
        };
        expect(green(true), `${key} ${tier}: turned hands`).toBeGreaterThan(0.75);
        expect(green(false), `${key} ${tier}: living hands`).toBeLessThan(0.05);
      }
    }
    geometry.dispose();
  }
});

test('Street outfits deliver separate surfaces that fit the donor animation rig at every tier', () => {
  const bones = {
    ...{ head: 'torso', armL: 'torso', armR: 'torso', foreArmL: 'armL', foreArmR: 'armR', handL: 'foreArmL', handR: 'foreArmR' },
    ...{ torso: 'hip', legL: 'hip', legR: 'hip', shinL: 'legL', shinR: 'legR', footL: 'shinL', footR: 'shinR' },
  };
  const upright = ['idle', 'walk', 'run', 'shamble', 'infected-run', 'infected-lurch', 'infected-frail', 'infected-sprint'] as const;
  const clip = (id: string, lod: string) => {
    const baked = deliveredBake(`${id}:${lod}:infected`);
    baked.geometry.dispose();
    return baked.clip;
  };
  const joint = (c: ReturnType<typeof clip>, frame: number, part: number) => {
    const at = (frame * c.parts.length + part) * 16 + 12;
    return new Vector3(c.matrices[at], c.matrices[at + 1], c.matrices[at + 2]);
  };
  for (const [id, asset] of Object.entries(outfitRigs)) {
    expect(crowdBakeVariants(asset, registry)).toContain(id);
    expect(crowdBakeId({ id, asset })).toBe(id);
    const near = clip(id, 'lod0');
    for (const lod of ['lod0', 'lod1', 'lod2']) {
      const outfit = clip(id, lod);
      const donor = clip(asset, lod);
      expect(outfit.parts, id).toEqual(donor.parts);
      expect([outfit.frames, outfit.duration], id).toEqual([donor.frames, donor.duration]);
      // An outfit has its own bearing, so its poses are its own: they must fit the bones of the surface they move.
      const rest = (part: number, of = outfit) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(of.binds!, part * 16).invert());
      for (const [name, parent] of Object.entries(bones)) {
        const a = outfit.parts.indexOf(name),
          b = outfit.parts.indexOf(parent),
          length = rest(a).distanceTo(rest(b));
        let off = 0;
        for (let frame = 0; frame < outfit.frames; frame++) off = Math.max(off, Math.abs(joint(outfit, frame, a).distanceTo(joint(outfit, frame, b)) - length));
        expect(off, `${id} ${lod}: ${name} stays on ${parent}`).toBeLessThan(0.001);
        // And a figure must not change its step where the detail level changes. A reduced rig may hold a joint elsewhere
        // along the same limb: that much is no movement.
        let jump = 0;
        for (const gait of upright)
          for (let k = 0, first = infectedClips.indexOf(gait) * framesPerClip; k < framesPerClip; k++)
            jump = Math.max(jump, joint(outfit, first + k, a).distanceTo(joint(near, first + k, a)));
        expect(jump - rest(a).distanceTo(rest(a, near)), `${id} ${lod}: ${name} keeps its step`).toBeLessThan(0.15);
      }
    }
  }
});

test('Infected enclosure animals retain their eye glow on every delivered surface', () => {
  for (const def of infectedDefinitions.filter(d => d.enclosureAnimal)) {
    for (const lod of ['lod0', 'lod1', 'lod2'] as const) {
      const key = `${def.asset}:${lod}:infected`;
      const { geometry, clip } = deliveredBake(key);
      const { position, uv, _part_index: part, _emissive: glow } = geometry.attributes,
        head = clip.parts.indexOf('head');
      if (assetView(def.asset)?.irisMask) {
        // The map marks the glowing iris (`irisEmission`): count the marked surface on both sides of the head, in m².
        const index = geometry.index!,
          rows = 6;
        for (const tier of ['high', 'low'] as const) {
          const texture = readWebp('public' + albedoUrl(registry.definition('skin.' + def.asset).skinAlbedo![lod], tier));
          const lit = [0, 0];
          for (let t = 0; t < index.count; t += 3) {
            const face = [0, 1, 2].map(k => index.getX(t + k));
            if (face.some(i => part.getX(i) !== head)) continue;
            const [a, b, c] = face.map(i => new Vector3().fromBufferAttribute(position, i));
            const area = new Triangle(a, b, c).getArea() / ((rows * (rows + 1)) / 2);
            for (let j = 0; j < rows; j++)
              for (let k = 0; j + k < rows; k++) {
                const w = [(j + 1 / 3) / rows, (k + 1 / 3) / rows];
                w.push(1 - w[0] - w[1]);
                const mix = (of: (i: number) => number) => w.reduce((sum, share, n) => sum + share * of(face[n]), 0);
                const label = texture.at(mix(i => uv.getX(i)), mix(i => uv.getY(i)))[3] / 255;
                if (label > 0.95) lit[mix(i => position.getZ(i)) > 0 ? 0 : 1] += area;
              }
          }
          // Up to 62 cm² on each side; a map without labels would light the whole head.
          for (const side of lit) {
            expect(side, `${key} ${tier}`).toBeGreaterThan(0.002);
            expect(side, `${key} ${tier}`).toBeLessThan(0.008);
          }
        }
      } else {
        const sides = new Set<number>();
        for (let i = 0; i < glow.count; i++) if (part.getX(i) === head && glow.getX(i) > 0) sides.add(Math.sign(position.getZ(i)));
        expect(sides.has(1) && sides.has(-1), key).toBe(true);
      }
      geometry.dispose();
    }
  }
});

test('Reduced street outfits keep the glowing eyes and open jaw', () => {
  for (const id of Object.keys(outfitRigs)) {
    for (const lod of ['lod1', 'lod2'] as const) {
      const key = `${id}:${lod}:infected`;
      const { geometry, clip } = deliveredBake(key);
      const face = paintedFace(id, lod, geometry, clip);
      // The shader paints both glowing irises on the surface in front of the face frame, or nowhere.
      expect(face.drawn, key).toBe(true);
      for (const eye of face.eyes) expect(eye.depth, `${key}: eye on the face`).toBeGreaterThan(face.depth);
      // It paints the open mouth the same way and hinges the chin. Else the map must show the dark opening itself.
      const painted = face.mouth.slice(1, -1).every(point => point.depth > face.depth) && face.chin > 0.5;
      for (const tier of ['high', 'low'] as const) {
        const texture = readWebp('public' + albedoUrl(registry.definition('skin.' + id).skinAlbedo![lod], tier));
        const darkest = Math.min(...face.mouth.map(point => Math.max(...texture.at(point.uv.x, point.uv.y).slice(0, 3))));
        expect(painted || darkest < 45, `${key} ${tier}: open mouth`).toBe(true);
      }
      geometry.dispose();
    }
  }
});

test('the companion pack sits at courier knee height on every LOD', async () => {
  for (const lod of ['lod0', 'lod1', 'lod2'] as const) {
    const dog = await registry.loadSkin('corgi.trellis', lod);
    dog.updateMatrixWorld(true);
    const pack = dog.getObjectByName('packSocket')!.matrixWorld.elements[13];
    const dogBounds = new Box3().setFromObject(dog.getObjectByName('skin_body')!, true);
    expect(dogBounds.min.y).toBeCloseTo(0, 2);
    expect(dogBounds.max.y).toBeLessThan(heroineStandingHeight / 2);
    for (const id of ['courier.trellis', 'courier-male.trellis']) {
      const courier = await registry.loadSkin(id, lod);
      const bounds = new Box3().setFromObject(courier);
      const knee = courier.getObjectByName('shinL')!.matrixWorld.elements[13];
      const fittedKnee = knee * heroineStandingHeight / (bounds.max.y - bounds.min.y);
      expect(Math.abs(pack - fittedKnee)).toBeLessThan(0.06);
      disposeCharacter(courier);
    }
    disposeCharacter(dog);
  }
});

test('streaming a distant or shared batch keeps the available close model visible', () => {
  const state = new CrowdState({ systems: {} } as ConstructorParameters<typeof CrowdState>[0]);
  state.registry = registry;
  const figures = new CrowdFigures(state, {
    figureKey: (e: CrowdFigure) => e.archetype,
    requestBatch: async () => {},
  } as unknown as CrowdServices);
  for (const key of ['inf.mega-alpha', creamDogAsset]) {
    const asset = key === creamDogAsset ? dogAsset : key;
    state.definitions.set(key, { id: key, asset, windup: 0.5 });
    const e = { id: 1, archetype: key, health: { current: 1 }, transform: { x: 0, y: 0.7, z: 0 } } as CrowdFigure;
    const pick = () => figures.figureBatch(e, undefined, state.heroIds, true)?.batch;
    state.batches.set(key + ':lod0', { lod: 'lod0' } as Batch);
    expect(pick()?.lod).toBe('lod0');
    state.batches.set(key + ':lod2', { lod: 'lod2' } as Batch);
    expect(pick()?.lod).toBe('lod2');
    if (key === creamDogAsset) {
      state.batches.set(dogAsset + ':lod1', { lod: 'lod1' } as Batch);
      expect(pick()?.lod).toBe('lod1');
    }
  }
});

test('the companion rests between runs, yields to warnings and gallops at courier speed', async () => {
  const dog = await registry.loadSkin('corgi.trellis', 'lod2');
  dog.getObjectByName('root')!.userData.companionScale = dog.getObjectByName('body')!.position.y / 0.4;
  const animator = new QuadrupedAnimator(dog);
  const seen = new Set<string>();
  for (let i = 0; i <= 120; i++) {
    animator.update(i / 10, 0, 0);
    seen.add(animator.clip);
  }
  expect([...seen]).toEqual(['corgi-idle', 'corgi-sit', 'corgi-scratch']);
  expect(animator.clip).toBe('corgi-idle');
  animator.update(12.1, 0, 0, { stage: 'bark' });
  expect(animator.clip).toBe('corgi-bark');
  animator.sitAfter = 0;
  animator.update(12.2, 0, 0);
  animator.update(18.5, 0, 0);
  expect(animator.clip).toBe('corgi-sit');
  for (let i = 1; i <= 60; i++) {
    dog.position.x = survivor.speed * i / 60;
    const phase = animator.gaitPhase;
    animator.update(18.5 + i / 60, survivor.speed, dog.position.x);
    expect((animator.gaitPhase - phase + 1) % 1).toBeLessThan(3.47 / 60);
  }
  expect(animator.clip).toBe('corgi-gallop');
  expect(animator.limbGapCm()).toBeLessThan(0.1);
  disposeCharacter(dog);
});

test('the companion shakes across a tracked target and holds the pose while paused', async () => {
  const dog = await registry.loadSkin('corgi.trellis', 'lod1');
  const animator = new QuadrupedAnimator(dog);
  const head = dog.getObjectByName('head')!;
  const warning = { stage: 'growl' as const, threat: 2, toward: { x: 1, z: 0 } };
  const sample = (frame: number) => {
    animator.biteAge = frame / 60;
    animator.update(animator.biteAge, 0, 0, warning);
    return head.rotation.y;
  };
  sample(0);
  expect(sample(8)).toBeGreaterThan(0.2);
  const opposite = sample(13);
  expect(opposite).toBeLessThan(-0.2);
  expect(sample(13)).toBeCloseTo(opposite);
  expect(Math.abs(sample(42))).toBeLessThan(0.1);
  disposeCharacter(dog);
});
