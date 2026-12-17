import { infectedClips, framesPerClip } from './crowdClipNames';
import { crowdLimbParts } from '../assets/crowdParts';
// Runtime adaptation of Bruno InstancedGroup.js (MIT).
import {
  AnimationMixer,
  LoopOnce,
  BufferAttribute,
  DoubleSide,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Vector3,
  type BufferGeometry,
  type Color,
  type Euler,
  type Group,
  type Object3D,
  type MeshBasicMaterial,
  type MeshStandardMaterial,
  type SkinnedMesh,
  type Texture,
} from 'three';
import { packSkin, restInverses } from './skinnedCrowd';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { characterNodes } from '../../data/survivor';
import { authoredClips, groundClips, sampleClip, strideScale } from './clips';
import type { CharacterRig } from './rig';
import type { CrowdClip } from '../assets/crowd';
import { authoredSoles } from './footSoles';
type SkinnedCrowdClip = CrowdClip & { binds: Float32Array };
type BakedCrowd = {
  geometry: import('three').BufferGeometry;
  clip: SkinnedCrowdClip;
  shirtColor: import('three').Color | undefined;
  doubleSided: boolean;
  strideScale: number;
  texture?: Texture;
};
// Keep sampled animation and small bind transforms across loads. The source
// registry already owns the geometry; cached expanded triangle soup otherwise
// pins another vertex buffer after the scene indexes/disposes its own copy.
const bakedCrowds = new Map<string, { clip: SkinnedCrowdClip; transforms: Matrix4[] }>();
const bakedCrowdLimit = 64;
// LODs with exactly the same skeleton share geometry-independent samples
// within a cold load. Grounded/death poses still sample each model's own bounds.
const rigPoses = new Map<string, Map<string, Float32Array>>();
export { infectedClips, civilianClips, framesPerClip } from './crowdClipNames';
/** Clips whose feet legitimately leave the floor plane (seated, knocked down, rising, dying): Scene Lab's rule. */
const unplantedClips = /death|die|knockdown|flung|get-up|crawl|collapse|rise|sit|stand-up|grabbed|bitten|down/;
const sole = new Vector3();
/** Bake once at level load: merged color geometry, part indices and the shared authored glTF actions. */
export function bakeInfected(...args: Parameters<typeof bakeInfectedSteps>): BakedCrowd {
  const steps = bakeInfectedSteps(...args);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}
/** Same bake, paced behind a loading card. Keep each CPU slice short without
 * changing any sampled frame, vertex, material or retained clip. */
export async function bakeInfectedAsync(
  pause: () => Promise<void>,
  budgetMs: number,
  ...args: Parameters<typeof bakeInfectedSteps>
): Promise<BakedCrowd> {
  const steps = bakeInfectedSteps(...args);
  let start = performance.now(),
    step = steps.next();
  while (!step.done) {
    if (performance.now() - start >= budgetMs) {
      await pause();
      start = performance.now();
    }
    step = steps.next();
  }
  return step.value;
}
function* bakeInfectedSteps(
  root: Group,
  animatedNodes: readonly string[] = [],
  crawlingRestPose = false,
  clipNames: readonly string[] = infectedClips,
  cacheKey?: string,
  preserveIndices = false,
  preserveUV = false,
  surface?: Group,
): Generator<void, BakedCrowd> {
  requireSkinnedMesh(root);
  preserveUV ||= root.userData.assetTextureMode === 'baseColor' || root.getObjectByName('root')?.userData.crowdAtlas === true;
  const texturedHumanoid = preserveUV && !root.getObjectByName('body');
  const rig = characterRig(root);
  const animalRig =
    !!root.getObjectByName('body') || (root.getObjectByName('root')?.userData.crowdQuadruped === true && !!root.getObjectByName('legFL'));
  const parts = poseParts(root, rig, animatedNodes, animalRig);
  const joints = poseJoints(root, parts);
  if (preserveIndices) root.updateMatrixWorld(true);
  const sourceSoles = authoredSoles(root);
  const sharedPoses = sharedPoseSet(root, parts, joints, preserveIndices, crawlingRestPose, sourceSoles);
  const key = cacheKey ? `${cacheKey}:${crawlingRestPose}:${animatedNodes.join(',')}:${clipNames.join(',')}:${preserveUV}` : undefined;
  const template = key ? bakedCrowds.get(key) : undefined,
    cached = template?.clip;
  if (template) {
    bakedCrowds.delete(key!);
    bakedCrowds.set(key!, template);
    root.updateMatrixWorld(true);
  }
  const matrices = cached ? cached.matrices : new Float32Array(clipNames.length * framesPerClip * parts.length * 16);
  if (!cached) {
    const sampling = { root, rig, parts, joints, animalRig, crawlingRestPose, sourceSoles, sharedPoses };
    yield* samplePoses(sampling, clipNames, matrices as Float32Array);
  }
  yield;
  const transforms = template?.transforms ?? [];
  // Welded bodies keep vertices in world rest space. The shader combines unchanged joint rows with inverse binds.
  const binds = restInverses(parts);
  // A vertex-painted costume shares the animation rig's palette and exact
  // inverse binds. Bind rigid cut caps by joint name on the costume itself.
  const source = surface ?? root;
  const bake: MeshBake = {
    root: source,
    rig,
    parts: surface ? parts.map(part => surface.getObjectByName(part.name) ?? part) : parts,
    animalRig,
    preserveUV,
    preserveIndices,
    texturedHumanoid,
    cacheTransforms: !!key,
    transforms,
    meshIndex: 0,
    geometries: [],
    shirtColor: undefined,
    texture: undefined,
    doubleSided: false,
  };
  source.traverse(node => {
    if (node instanceof Mesh) bakeMesh(bake, node);
  });
  yield;
  const geometry = mergeGeometries(bake.geometries);
  if (!geometry) throw new Error('Infected geometry merge failed');
  for (const source of bake.geometries) source.dispose();
  yield;
  // CrowdView welds and packs these attributes immediately; avoid interleaving
  // them only to deinterleave the same data again before that weld.
  if (!preserveIndices) yield* interleaveStatic(geometry, preserveUV);
  const clip: SkinnedCrowdClip = cached || {
    parts: parts.map(part => part.name),
    frames: framesPerClip * clipNames.length,
    duration: clipNames.length,
    matrices,
    binds,
  };
  clip.binds = binds;
  geometry.userData.crowdBinds = Array.from(binds);
  if (preserveUV) geometry.userData.crowdAtlas = true;
  if (surface) geometry.userData.sculptedCrown = !animalRig;
  const spectacleTop = root.getObjectByName('root')?.userData.spectacleTop;
  if (typeof spectacleTop === 'number') geometry.userData.crowdGlassesTop = spectacleTop;
  const { shirtColor, doubleSided, texture } = bake;
  const baked = { geometry, clip, shirtColor, doubleSided, strideScale: strideScale(root), texture };
  if (key) {
    bakedCrowds.set(key, { clip, transforms });
    if (bakedCrowds.size > bakedCrowdLimit) {
      const oldest = bakedCrowds.keys().next().value!;
      bakedCrowds.delete(oldest);
    }
  }
  return baked;
}
function requireSkinnedMesh(root: Group): void {
  let hasSkinnedMesh = false;
  root.traverse(node => {
    if ((node as SkinnedMesh).isSkinnedMesh) hasSkinnedMesh = true;
  });
  if (!hasSkinnedMesh) throw new Error('Crowd bake requires the v2 skinned figure contract');
}
/** The character rig; missing named nodes become empty children of the root. */
function characterRig(root: Group): CharacterRig {
  const rig = {} as CharacterRig;
  for (const name of characterNodes) {
    let node = root.getObjectByName(name);
    if (!node) {
      node = root.clone(false);
      node.name = name;
      node.position.set(0, 0, 0);
      root.add(node);
    }
    rig[name] = node;
  }
  return rig;
}
/** The sampled pose parts: the character nodes, the asset's animated nodes and (animals) every skin bone. */
function poseParts(root: Group, rig: CharacterRig, animatedNodes: readonly string[], animalRig: boolean): Object3D[] {
  // Quadruped skins carry an extended animal pose set (trunk, tail, four
  // legs and paws). Weapon/backpack sockets are not used by animals and would
  // push the sampled pose indices beyond the shared 32-part crowd contract.
  const parts: Object3D[] = characterNodes.filter(name => !animalRig || !/Socket/.test(name)).map(name => rig[name]);
  for (const name of animatedNodes) {
    const node = root.getObjectByName(name);
    if (node && !parts.includes(node)) parts.push(node);
  }
  // Some quadruped cast rigs contain more deforming bones than their legacy
  // AssetDef animatedNodes list (lion rigs add neck, four legs, paws and body).
  // The skin itself is authoritative; include its named bones in the pose set.
  if (animalRig)
    root.traverse(node => {
      const skinned = node as SkinnedMesh;
      if (!skinned.isSkinnedMesh) return;
      for (const bone of skinned.skeleton.bones) {
        if (/Socket/.test(bone.name) || parts.includes(bone)) continue;
        parts.push(bone);
      }
    });
  return parts;
}
/** Pose frames need joint matrices, not every rigid mesh's world matrix: each part's ancestors, in tree order.
 * Source meshes get a full update once after the rest pose is restored, before geometry extraction. */
function poseJoints(root: Group, parts: Object3D[]): Object3D[] {
  const required = new Set<Object3D>();
  for (const part of parts)
    for (let node: Object3D | null = part; node; node = node.parent) {
      required.add(node);
      if (node === root) break;
    }
  const joints: Object3D[] = [];
  root.traverse(node => {
    if (required.has(node)) joints.push(node);
  });
  return joints;
}
/** Geometry-independent clip samples shared by LODs with exactly the same skeleton (within a cold load). */
function sharedPoseSet(
  root: Group,
  parts: Object3D[],
  joints: Object3D[],
  preserveIndices: boolean,
  crawlingRestPose: boolean,
  sourceSoles: ReturnType<typeof authoredSoles>,
): Map<string, Float32Array> | undefined {
  const poseKey =
    preserveIndices && !root.parent && !root.animations.length && !root.getObjectByName('body')
      ? JSON.stringify([
          crawlingRestPose,
          sourceSoles,
          parts.map(part => joints.indexOf(part)),
          joints.map(node => [
            node.name,
            joints.indexOf(node.parent!),
            node.matrixAutoUpdate,
            node.matrixWorldAutoUpdate,
            node.matrix.elements,
            node.rotation.order,
            node.userData.cowerHeadLift,
          ]),
        ])
      : undefined;
  const sharedPoses = poseKey ? (rigPoses.get(poseKey) ?? new Map<string, Float32Array>()) : undefined;
  if (poseKey) {
    rigPoses.delete(poseKey);
    rigPoses.set(poseKey, sharedPoses!);
    if (rigPoses.size > 8) rigPoses.delete(rigPoses.keys().next().value!);
  }
  return sharedPoses;
}
function updateJoints(joints: Object3D[]): void {
  for (const node of joints) {
    if (node.matrixAutoUpdate) node.updateMatrix();
    if (node.matrixWorldAutoUpdate) {
      if (node.parent) node.matrixWorld.multiplyMatrices(node.parent.matrixWorld, node.matrix);
      else node.matrixWorld.copy(node.matrix);
    }
    node.matrixWorldNeedsUpdate = false;
  }
}
interface PoseSampling {
  root: Group;
  rig: CharacterRig;
  parts: Object3D[];
  joints: Object3D[];
  animalRig: boolean;
  crawlingRestPose: boolean;
  sourceSoles: ReturnType<typeof authoredSoles>;
  sharedPoses: Map<string, Float32Array> | undefined;
}
/** Floor probes for grounding sampled frames: the two soles (humanoids) or every declared hoof point (animals). */
interface Grounding {
  soleHeight: number;
  floor: number;
  lowestSole: () => number;
  hoofPoints: { paw: Object3D; point: Vector3 }[];
  hoofFloor: number;
  lowestHoof: () => number;
}
function grounding({ root, rig, sourceSoles }: PoseSampling): Grounding {
  // Standing and gait frames keep both soles on the floor (QA: infected feet 2-6 cm under the floor in the hunched
  // idle and lurch): retargeted onto shorter or differently proportioned rigs, the authored crouch can put a heel or toe
  // under the ground. Same heel/toe points as the footwork solver and CrowdFigureProbe; the pelvis rises by the deficit.
  const feet = [rig.footL, rig.footR],
    soleHeight = (root.updateMatrixWorld(true), rig.footL.getWorldPosition(sole).y / rig.hip.parent!.getWorldScale(sole).y);
  const lowestSole = () =>
    Math.min(
      ...feet.flatMap((foot, side) =>
        sourceSoles
          ? sourceSoles[side].map(point => sole.copy(point).applyMatrix4(foot.matrixWorld).y)
          : [-0.05, 0.085].map(x => sole.set(x, -soleHeight, 0).applyMatrix4(foot.matrixWorld).y),
      ),
    );
  const floor = lowestSole();
  const hoofPoints = hoofProbes(root);
  const lowestHoof = () => {
    let bottom = Infinity;
    for (const { paw, point } of hoofPoints) bottom = Math.min(bottom, sole.copy(point).applyMatrix4(paw.matrixWorld).y);
    return bottom;
  };
  const hoofFloor = hoofPoints.length ? lowestHoof() : 0;
  return { soleHeight, floor, lowestSole, hoofPoints, hoofFloor, lowestHoof };
}
/** Zebra's long multi-part legs retain authored joint offsets. Ground all four real
 * hoof bounds together instead of moving a whole upper leg away from its shoulder. */
function hoofProbes(root: Group): { paw: Object3D; point: Vector3 }[] {
  const preserveAnimalJoints = root.getObjectByName('root')?.userData.ss_preserveAnimalJoints === true;
  const declaredHooves = root.getObjectByName('root')?.userData.animalSoles as Record<string, number[][]> | undefined;
  return declaredHooves
    ? Object.entries(declaredHooves).flatMap(([name, points]) => {
        const paw = root.getObjectByName(name);
        return paw ? points.map(point => ({ paw, point: new Vector3().fromArray(point) })) : [];
      })
    : preserveAnimalJoints
      ? ['pawFL', 'pawFR', 'pawBL', 'pawBR'].flatMap(name => {
          const paw = root.getObjectByName(name);
          if (!paw) return [];
          const points: { paw: Object3D; point: Vector3 }[] = [];
          paw.traverse(node => {
            if (!(node instanceof Mesh)) return;
            const position = node.geometry.getAttribute('position');
            for (let i = 0; i < position.count; i++)
              points.push({
                paw,
                point: paw.worldToLocal(new Vector3().fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld)),
              });
          });
          return points;
        })
      : [];
}
/** The authored clip a crowd clip samples (animals map the shared crowd set onto their own few clips). */
function sourceClip(clip: string, animalRig: boolean, flying: boolean, crawlingRestPose: boolean): string {
  return animalRig
    ? /^death-(side|crumple)$/.test(clip)
      ? `animal-${clip}`
      : /^(die|death-|flung|knockdown)/.test(clip)
        ? 'animal-death'
        : /^(idle|infected-idle|infected-search|civ-startle|civ-grabbed)$/.test(clip)
          ? 'corgi-idle'
          : /^(windup|swing|zebra-rear-kick|zebra-stampede)$/.test(clip)
            ? 'corgi-idle'
            : /^dog-/.test(clip)
              ? 'corgi-gallop'
              : flying
                ? 'infected-flight'
                : 'corgi-trot'
    : /^(zebra-|dog-)/.test(clip)
      ? 'idle'
      : crawlingRestPose && clip === 'crawl'
        ? 'infected-run'
        : clip;
}
/** Sample every clip's frames into `matrices` (part world matrices per frame), then restore the rest pose. */
function* samplePoses(sampling: PoseSampling, clipNames: readonly string[], matrices: Float32Array): Generator<void, void> {
  const { root, parts, sharedPoses } = sampling;
  const rest = parts.map(part => ({ position: part.position.clone(), rotation: part.rotation.clone() }));
  let matrixOffset = 0;
  const ground = grounding(sampling);
  const mixer = new AnimationMixer(root);
  for (const clip of clipNames) {
    const reusable = !groundClips.test(clip) && clip !== 'animal-death';
    const shared = reusable ? sharedPoses?.get(clip) : undefined;
    if (shared) {
      matrices.set(shared, matrixOffset);
      matrixOffset += shared.length;
      continue;
    }
    const clipStart = matrixOffset;
    matrixOffset = yield* sampleClipFrames(sampling, ground, mixer, rest, clip, matrices, matrixOffset);
    if (reusable) sharedPoses?.set(clip, new Float32Array(matrices.slice(clipStart, matrixOffset)));
  }
  mixer.uncacheRoot(root);
  for (let i = 0; i < parts.length; i++) {
    parts[i].position.copy(rest[i].position);
    parts[i].rotation.copy(rest[i].rotation);
  }
  root.updateMatrixWorld(true);
}
/** One clip's frames, grounded on soles or hooves; returns the matrix offset after them. */
function* sampleClipFrames(
  sampling: PoseSampling,
  ground: Grounding,
  mixer: AnimationMixer,
  rest: { position: Vector3; rotation: Euler }[],
  clip: string,
  matrices: Float32Array,
  matrixOffset: number,
): Generator<void, number> {
  const { root, rig, parts, joints, animalRig } = sampling;
  const { hoofPoints, soleHeight } = ground;
  const embedded = root.animations.find(animation => animation.name === clip);
  const action = embedded ? mixer.clipAction(embedded).setLoop(LoopOnce, 1) : undefined;
  if (action) {
    action.clampWhenFinished = true;
    action.reset().play();
  }
  const name = sourceClip(clip, animalRig, !!root.getObjectByName('wingL'), sampling.crawlingRestPose);
  const duration = embedded?.duration ?? authoredClips.get(name)!.duration,
    planted =
      !hoofPoints.length &&
      (!animalRig || root.getObjectByName('root')?.userData.groundedAnimal === true) &&
      soleHeight > 0 &&
      !unplantedClips.test(clip);
  for (let frame = 0; frame < framesPerClip; frame++) {
    for (let i = 0; i < parts.length; i++) {
      parts[i].position.copy(rest[i].position);
      parts[i].rotation.copy(rest[i].rotation);
    }
    const t = frame / (framesPerClip - 1);
    if (action) mixer.setTime(t * duration);
    else sampleClip(root, name, t * duration);
    updateJoints(joints);
    if (hoofPoints.length && !unplantedClips.test(clip)) {
      const deficit = ground.hoofFloor - ground.lowestHoof();
      if (Math.abs(deficit) > 1e-4) {
        rig.hip.position.y += deficit / rig.hip.parent!.getWorldScale(sole).y;
        updateJoints(joints);
      }
    }
    if (planted) {
      const deficit = ground.floor - ground.lowestSole();
      if (deficit > 1e-4) {
        rig.hip.position.y += deficit / rig.hip.parent!.getWorldScale(sole).y;
        updateJoints(joints);
      }
    }
    for (const part of parts) {
      part.matrixWorld.toArray(matrices, matrixOffset);
      matrixOffset += 16;
    }
    if ((frame + 1) % 6 === 0) yield;
  }
  action?.stop();
  return matrixOffset;
}
/** Mesh extraction state: inputs, the cached bind transforms and the folded material results. */
interface MeshBake {
  root: Group;
  rig: CharacterRig;
  parts: Object3D[];
  animalRig: boolean;
  preserveUV: boolean;
  preserveIndices: boolean;
  texturedHumanoid: boolean;
  cacheTransforms: boolean;
  transforms: Matrix4[];
  meshIndex: number;
  geometries: BufferGeometry[];
  shirtColor: Color | undefined;
  texture: Texture | undefined;
  doubleSided: boolean;
}
const relative = new Matrix4();
const capNames = ['head', 'armL', 'armR', 'foreArmL', 'foreArmR', 'legL', 'legR'];
/** One visible mesh (or stump cap) becomes a rest-space geometry with crowd skin, color and mask attributes. */
function bakeMesh(bake: MeshBake, node: Mesh): void {
  const { parts, preserveUV } = bake;
  let capNode: Object3D | null = node;
  while (capNode && !capNode.name.startsWith('stump_')) capNode = capNode.parent;
  const capIndex = preserveUV && capNode ? capNames.indexOf(capNode.name.replace(/^stump_/, '')) : -1;
  const cap = capIndex >= 0;
  for (let ancestor: Object3D | null = node; ancestor; ancestor = ancestor.parent)
    if ((!ancestor.visible || ancestor.name.startsWith('stump_')) && !cap) return;
  // A named animated part can itself be a Mesh (not only a parent joint).
  let owner: Object3D | null = node;
  while (owner && !parts.includes(owner)) owner = owner.parent;
  const part = parts.indexOf(owner ?? bake.rig.root);
  const geometry = restGeometry(bake, node, cap);
  // Every source material is folded into vertex colors, yielding one draw per role.
  const material = (Array.isArray(node.material) ? node.material[0] : node.material) as MeshBasicMaterial & MeshStandardMaterial;
  if (preserveUV && material.map) {
    if (bake.texture && bake.texture !== material.map) throw new Error('Textured infected crowd assets must use one shared atlas');
    bake.texture = material.map;
  }
  bake.doubleSided ||= material.side === DoubleSide;
  const count = geometry.getAttribute('position').count;
  const clothing =
    material.name === 'pal_infectedShirt' || (bake.texturedHumanoid && /^(torso|arm|foreArm|leg|shin)/.test(owner?.name ?? ''));
  if (clothing) bake.shirtColor = material.color.clone();
  const colors = vertexColors(geometry, material, count);
  const packed = crowdSkin(bake, node, geometry, part, count);
  const indices = new Float32Array(count);
  indices.set(packed.dominant);
  const { shirt, emissive } = shirtAndEmissive(bake, node, geometry, material, indices, cap, count);
  // Integer bits in the fourth weight identify every limb touched by a
  // triangle. Its fractional part remains the fourth skin weight. Shared
  // vertices are compacted after this triangle-local mask is assigned.
  if (!cap && preserveUV) {
    const groups = crowdLimbParts(bake.animalRig);
    for (let t = 0; t < count; t += 3) {
      let mask = 0;
      for (let k = 0; k < 3; k++)
        for (let group = 0; group < groups.length; group++) if (groups[group].includes(parts[indices[t + k]].name)) mask |= 1 << group;
      for (let k = 0; k < 3; k++) packed.skin[(t + k) * 4 + 3] += mask;
    }
  }
  geometry.setAttribute('_skin', new BufferAttribute(packed.skin, 4));
  geometry.deleteAttribute('_crowd_region');
  geometry.deleteAttribute('_crowd_part');
  geometry.deleteAttribute('skinIndex');
  geometry.deleteAttribute('skinWeight');
  if (preserveUV) {
    const sourceUV = geometry.getAttribute('uv'),
      uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      uv[i * 2] = sourceUV?.getX(i) ?? 0;
      uv[i * 2 + 1] = sourceUV?.getY(i) ?? 0;
    }
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  }
  geometry.setAttribute('_shirt', new BufferAttribute(shirt, 1));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setAttribute('_emissive', new BufferAttribute(emissive, 1));
  geometry.setAttribute('_part_index', new BufferAttribute(indices, 1));
  if (preserveUV) {
    const cover = new Float32Array(count).fill(cap ? 1024 + capIndex : 0);
    const caps = geometry.getAttribute('_cap');
    if (caps) {
      for (let i = 0; i < count; i++) cover[i] = 1024 + caps.getX(i);
      geometry.deleteAttribute('_cap');
    }
    const paint = geometry.getAttribute('_role');
    if (paint) {
      // Negative regions bypass the atlas. Crown paint tucks under a hat.
      for (let i = 0; i < count; i++) {
        const role = paint.getX(i);
        shirt[i] = bake.animalRig || role === 2 || role === -6 ? -10 : role - 30;
        cover[i] = role === -2 || role === -6 ? 4 : 0;
        emissive[i] = role === 2 ? (bake.animalRig ? 1 : 2) : 0;
      }
      geometry.deleteAttribute('_role');
    }
    geometry.setAttribute('_vein', new BufferAttribute(cover, 1));
  }
  if (!preserveUV) geometry.deleteAttribute('uv');
  bake.geometries.push(geometry);
}
/** The mesh's triangles (float attributes) moved into world rest space by its (cached) bind transform. */
function restGeometry(bake: MeshBake, node: Mesh, cap: boolean): BufferGeometry {
  // Reuse the exact first bake's double-precision bind transform. Sampling
  // and restoring Euler clips can round a rest quaternion. The bind used
  // for geometry must match the sampled atlas on subsequent loads.
  const bind = bake.transforms[bake.meshIndex++];
  if (bind) relative.copy(bind);
  else {
    if ((node as SkinnedMesh).isSkinnedMesh) relative.copy(bake.root.matrixWorld);
    else relative.copy(node.matrixWorld);
    if (bake.cacheTransforms) bake.transforms.push(relative.clone());
  }
  // CrowdView can retain authored indices through the bake. Expanding every
  // triangle first repeated transforms, attribute packing and welding work.
  // Civilian grip tessellation still requests the original triangle soup.
  const geometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
  if (bake.preserveIndices && !geometry.index) {
    const indices = new Uint32Array(geometry.getAttribute('position').count);
    for (let i = 0; i < indices.length; i++) indices[i] = i;
    geometry.setIndex(new BufferAttribute(indices, 1));
  }
  if (cap) {
    geometry.computeVertexNormals();
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2));
  }
  // Meshopt GLBs may use normalized integer attributes; transforms must write floats.
  for (const name of ['position', 'normal', ...(bake.preserveUV ? ['uv'] : [])]) {
    const attribute = geometry.getAttribute(name);
    if (!attribute && name === 'uv') continue;
    if (attribute.array instanceof Float32Array && !attribute.normalized) continue;
    const values = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++)
      for (let c = 0; c < attribute.itemSize; c++) values[i * attribute.itemSize + c] = attribute.getComponent(i, c);
    geometry.setAttribute(name, new BufferAttribute(values, attribute.itemSize));
  }
  geometry.applyMatrix4(relative);
  return geometry;
}
/** Material color times the authored COLOR_0. Shared atlas materials can disable vertexColors; skinned palette
 * regions still own their authored COLOR_0 data (e.g. the firefighter's dark collar). */
function vertexColors(geometry: BufferGeometry, material: MeshBasicMaterial & MeshStandardMaterial, count: number): Float32Array {
  const colors = new Float32Array(count * 3);
  const sourceColor = geometry.getAttribute('color');
  const base = material.color?.toArray() ?? [0.4, 0.3, 0.25];
  for (let i = 0; i < count; i++) {
    colors[i * 3] = base[0] * (sourceColor ? sourceColor.getX(i) : 1);
    colors[i * 3 + 1] = base[1] * (sourceColor ? sourceColor.getY(i) : 1);
    colors[i * 3 + 2] = base[2] * (sourceColor ? sourceColor.getZ(i) : 1);
  }
  return colors;
}
/** Skin joints remapped onto the pose parts (rigid meshes bind fully to their owning part), packed for the crowd shader. */
function crowdSkin(bake: MeshBake, node: Mesh, geometry: BufferGeometry, part: number, count: number): ReturnType<typeof packSkin> {
  const { parts } = bake;
  const skinIndex = geometry.getAttribute('skinIndex'),
    skinWeight = geometry.getAttribute('skinWeight');
  const map =
    (node as SkinnedMesh).skeleton?.bones.map(bone => {
      const name = bone.userData.crowdJoint ?? bone.name;
      return parts.findIndex(p => p.name === name);
    }) ?? [];
  if (map.some(part => part < 0 || part >= 32))
    throw new Error(
      `Crowd skin joints must belong to the 32-part pose contract (parts=${parts.map(p => p.name).join(',')}; map=${map.join(',')})`,
    );
  const joints = new Float32Array(count * 4),
    weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++)
    for (let c = 0; c < 4; c++) {
      if (skinIndex) {
        joints[i * 4 + c] = Math.max(0, map[skinIndex.getComponent(i, c)] ?? part);
        weights[i * 4 + c] = skinWeight.getComponent(i, c);
      } else {
        joints[i * 4 + c] = part;
        weights[i * 4 + c] = c === 0 ? 1 : 0;
      }
    }
  const semantic = geometry.getAttribute('_crowd_part'),
    semanticParts = semantic ? Float32Array.from({ length: count }, (_, i) => map[semantic.getX(i)]) : undefined;
  return packSkin(joints, weights, count, semanticParts);
}
/** Per-vertex shirt/skin/cap region codes and the eye glow. */
function shirtAndEmissive(
  bake: MeshBake,
  node: Mesh,
  geometry: BufferGeometry,
  material: MeshBasicMaterial & MeshStandardMaterial,
  indices: Float32Array,
  cap: boolean,
  count: number,
): { shirt: Float32Array; emissive: Float32Array } {
  const shirt = new Float32Array(count),
    emissive = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const name = bake.parts[indices[i]].name;
    const region = geometry.getAttribute('_crowd_region');
    shirt[i] = cap
      ? -10
      : (region?.getX(i) ?? 0) > 2.5
        ? -12
        : !material.map
          ? /^(pal_)?skin/.test(material.name) || (region?.getX(i) ?? 0) > 0.5
            ? -11
            : -10
          : region
            ? region.getX(i) > 1.5
              ? -6
              : region.getX(i) > 0.5
                ? -1
                : 0
            : name === 'head' || /^hand[LR]$/.test(name)
              ? -1
              : 0;
    emissive[i] = node.userData.crowdEye === true || material.name === 'emi_infectedEye' ? 2 : 0;
  }
  return { shirt, emissive };
}
/** WebGPU guarantees eight vertex buffers. Six static attributes share one buffer,
 * leaving room for the instance matrix, tint, clip frame and limb mask (five total). */
function* interleaveStatic(geometry: BufferGeometry, preserveUV: boolean): Generator<void, void> {
  const names = ['position', 'normal', 'color', '_shirt', '_emissive', '_part_index', ...(preserveUV ? ['uv'] : [])];
  const attributes = names.map(name => geometry.getAttribute(name));
  const stride = attributes.reduce((sum, attribute) => sum + attribute.itemSize, 0);
  const data = new InterleavedBuffer(new Float32Array(attributes[0].count * stride), stride);
  let offset = 0;
  for (let a = 0; a < attributes.length; a++) {
    const attribute = attributes[a];
    for (let i = 0; i < attribute.count; i++)
      for (let c = 0; c < attribute.itemSize; c++) data.array[i * stride + offset + c] = attribute.getComponent(i, c);
    geometry.setAttribute(names[a], new InterleavedBufferAttribute(data, attribute.itemSize, offset));
    offset += attribute.itemSize;
    yield;
  }
}
