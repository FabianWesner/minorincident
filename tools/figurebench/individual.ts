import { Box3, Vector3, AnimationMixer, LoopOnce, type Group, type SkinnedMesh } from 'three';
import { dogTimings } from '../../src/render/characters/motion/dogs';
import { QuadrupedAnimator, type CorgiWarning } from '../../src/render/characters/QuadrupedAnimator';
import { strideScale, cadenceStride, authoredClips, retargetClip, settleGroundPose, skinClips } from '../../src/render/characters/clips';
import { CorgiFace } from '../../src/render/characters/corgiFace';
import { ears } from '../../src/render/npc/earMotion';
import type { Node } from 'three/webgpu';
import { vec4 } from 'three/tsl';
import { resolveRig } from '../../src/render/characters/rig';
import { KeyframeAnimator } from '../../src/render/characters/KeyframeAnimator';
import { courierFace, expression } from '../../src/render/characters/courierFace';
import { onFootCourierMaterial } from '../../src/render/characters/courierDepth';
import { arrangeOutfit } from '../../src/render/characters/wardrobe';
import { travel } from '../../src/render/characters/motion/travel';
import { strikes } from '../../src/render/characters/motion/strike';
import { shots } from '../../src/render/characters/motion/ranged';
import { reactions } from '../../src/render/characters/motion/impact';
import { movementClip } from '../../src/render/characters/motion/pose';
import { fitCivilianHeight, adultMaleStandingHeight } from '../../src/render/npc/figureHeight';
import type { Materials } from '../../src/render/Materials';
import type { Actor } from './actors';
import { localRegistry, type loadPack } from './assets';
import type { Tier, Figure } from './catalog';
import type { Clip } from './motion';

function courier(root: Group, materials: Materials) {
  const moves = { ...travel, ...reactions, ...strikes, ...shots };
  // `die` and `knockdown` are his falls. The other ones belong to the crowd, which lays each on the road (fallGround.ts).
  const clips = [
    ...new Set(
      [...Object.keys(moves), ...authoredClips.keys()].filter(
        n => !/^corgi-|^infected-|^npc-|^civ-|^ff-|^animal-|^alpha-|^infection-|^death-|^flung$|shamble|windup/.test(n),
      ),
    ),
  ]
    .sort((a, b) => Number(b === 'idle') - Number(a === 'idle'))
    .map(name => ({
      name,
      speed: name === 'walk' ? 1.2 : name === 'run' ? 4 : 0,
      seconds: authoredClips.get(name)?.duration ?? (name.startsWith('shoot-') ? 0.22 : 0.54),
    }));
  const character = resolveRig(root, adultMaleStandingHeight);
  const rig = character.root;
  const rest = (root.getObjectByName('skin_body') as SkinnedMesh).skeleton.bones.map(b => ({
    b,
    p: b.position.clone(),
    q: b.quaternion.clone(),
  }));
  const mixer = new AnimationMixer(rig);
  // The game's stride clock sets a gait's length, not the length of the authored clip.
  for (const c of clips.filter(c => c.speed)) {
    const animator = new KeyframeAnimator(character, skinClips, root);
    let turns = 0,
      last = 0,
      tick = 0;
    while (turns < 4 && tick < 600) {
      root.position.x = (++tick * c.speed) / 60;
      animator.update(gait(c), tick, 1, 0, undefined, false, () => 0);
      if (tick < 60) continue;
      const turned = (animator.phaseValue - last + 1) % 1;
      if (tick > 60) turns += turned;
      last = animator.phaseValue;
    }
    c.seconds = (tick - 60) / 60 / turns;
  }
  function gait({ name, speed = 0 }: Clip) {
    return { animation: name, scriptedClip: name, animationTick: 0, velocity: { x: speed, z: 0 } } as Parameters<
      KeyframeAnimator['update']
    >[0];
  }
  function start({ name, seconds, speed = 0 }: Clip) {
    mixer.stopAllAction();
    for (const { b, p, q } of rest) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    root.position.x = 0;
    root.updateMatrixWorld(true);
    // Start, stop and pivot are automatically blended in normal travel.
    // Expose their authored keys individually too.
    if (!/^(start|stop|turn-left|turn-right)$/.test(name)) {
      const animator = new KeyframeAnimator(character, skinClips, root);
      const pose = gait({ name, seconds, speed });
      // Show a gait in full stride: the step off from a standstill belongs to `start`.
      const lead = speed ? Math.ceil(1.2 / seconds) * seconds : 0;
      const step = (t: number) => {
        root.position.x = t * speed;
        animator.update(pose, (speed ? t : Math.min(t, seconds - 0.00001)) * 60, 1, 0, undefined, false, () => 0);
      };
      for (let t = 0; t < lead - 1 / 120; t += 1 / 60) step(t);
      return (t: number) => {
        step(lead + t);
        courierFace(materials).sample(
          t,
          expression(pose, t * 60, 1, name === 'ride', name.startsWith('shoot'), false, false, false),
          0,
          0,
          name === 'idle' && t % 4 > 2.6 && t % 4 < 2.76 ? 1 : 0,
        );
        root.position.x = 0;
      };
    }
    const clip = moves[name] ? movementClip(rig, name, seconds, moves[name]) : retargetClip(rig, name, false, skinClips);
    const action = mixer.clipAction(clip).reset().setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    // In the game the contact solver keeps the shoes on the road through these transitions.
    const hip = rig.getObjectByName('hip')!,
      sampled = hip.position.clone();
    return (t: number) => {
      hip.position.copy(sampled);
      mixer.setTime(t);
      sampled.copy(hip.position);
      settleGroundPose(root);
    };
  }
  return { clips, start };
}
function dogs(root: Group, face: CorgiFace, corgi: boolean) {
  const scale = strideScale(root) * (root.getObjectByName('root')!.userData.companionScale ?? 1);
  const speeds: Record<string, number> = { 'corgi-walk': 0.82, 'corgi-trot': 2.1, 'corgi-gallop': 4.2 };
  const clips: Clip[] = Object.entries(dogTimings).map(([name, duration]) => {
    const speed = speeds[name] ?? 0;
    const seconds = speed
      ? cadenceStride(name, scale, speed, name.endsWith('gallop') ? 3.46 : name.endsWith('trot') ? 3.12 : undefined) / speed
      : duration;
    return { name, seconds, speed };
  });
  if (corgi)
    for (const [name, seconds] of Object.entries({ bite: 0.55, bitten: 0.46, pickup: 1, noise: 1.5, parcel: 3 }))
      clips.push({ name, seconds });
  const rest = root.children.map(node => node.clone(false));
  const bones = (root.getObjectByName('skin_body') as SkinnedMesh).skeleton.bones.map(b => ({
    b,
    q: b.quaternion.clone(),
    p: b.position.clone(),
  }));
  function start({ name, speed = 0 }: Clip) {
    root.children.forEach((node, i) => node.position.copy(rest[i].position));
    for (const { b, p, q } of bones) {
      b.position.copy(p);
      b.quaternion.copy(q);
    }
    root.position.x = 0;
    root.updateMatrixWorld(true);
    const animator = new QuadrupedAnimator(root);
    animator.sitAfter = name === 'corgi-sit' ? 0 : name === 'corgi-scratch' ? -2 : Infinity;
    const stage = (/^corgi-(stiffen|growl|bark|nervous)$/.test(name) ? name.slice(6) : 'none') as CorgiWarning['stage'];
    return (t: number) => {
      animator.biteAge = name === 'bite' ? t : Infinity;
      animator.bittenAge = name === 'bitten' ? t : Infinity;
      animator.pickupDistance = name === 'pickup' ? 0.5 : Infinity;
      if (name === 'noise') animator.noise = { tick: t * 60, source: { x: 1, z: 1 } };
      if (name === 'parcel') animator.parcel = { tick: t * 60, x: 1, z: 1, height: 1, weight: 1 };
      root.position.x = speed * t;
      animator.update(t + (speed ? 1 : 0), speed, t * speed, { stage });
      if (corgi) {
        ears(root, t, speed, stage !== 'none');
        face.update(t, stage !== 'none', stage === 'nervous', stage === 'growl' || name === 'bite', t);
      }
      root.position.x = 0;
    };
  }
  return { clips, start };
}
export async function individual(f: Figure, lod: Tier, pack: Awaited<ReturnType<typeof loadPack>>, materials: Materials): Promise<Actor> {
  const { texture, source } = pack;
  const registry = localRegistry(source);
  const root = await registry.loadSkin(f.id, lod);
  const body = root.getObjectByName('skin_body') as SkinnedMesh;
  const face = new CorgiFace(),
    corgi = f.id === 'corgi.trellis',
    male = f.id.startsWith('courier');
  const coat = male
    ? onFootCourierMaterial(materials, 'male', texture)
    : materials.fromTexture(f.id, texture, undefined, undefined, corgi ? () => face.surface(texture) : undefined);
  coat.movingFigure.value = 1;
  body.material = coat;
  if (corgi) {
    const size = root.getObjectByName('body')!.position.y / 0.4;
    root.getObjectByName('root')!.userData.companionScale = size;
    root.getObjectByName('tongue')?.position.addScaledVector(new Vector3(-0.039, 0.048, 0), size);
    coat.companion.value = 1;
    coat.figureFill.value = 1.8;
    coat.figureRim.value = 0.5;
  } else if (male) {
    root.getObjectByName('root')!.userData.faceElevation = 0.29;
    // The game compositor consumes the courier's grade mask as alpha.
    // Show the same RGB on our transparent, single-pass canvas.
    coat.outputNode = vec4((coat.outputNode as Node<'vec4'>).rgb, 1);
    arrangeOutfit(body);
    fitCivilianHeight(root, f.id);
  } else root.scale.multiplyScalar(0.76);
  root.updateMatrixWorld(true);
  function bounds(region?: RegExp) {
    root.updateMatrixWorld(true);
    const box = new Box3(),
      v = new Vector3();
    const { skinIndex } = body.geometry.attributes;
    for (let i = 0; i < skinIndex.count; i++) {
      if (region && !region.test(body.skeleton.bones[skinIndex.getX(i)].name)) continue;
      box.expandByPoint(body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld));
    }
    return box;
  }
  return {
    root,
    texture,
    bounds,
    dump: () => {
      root.updateMatrixWorld(true);
      const { position, skinIndex } = body.geometry.attributes,
        v = new Vector3();
      const posed: number[] = [],
        parts: number[] = [];
      for (let i = 0; i < position.count; i++) {
        posed.push(...body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld));
        parts.push(skinIndex.getX(i), 0, 0, 0);
      }
      const index = [...body.geometry.index!.array].slice(0, body.geometry.drawRange.count);
      const bind = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)]).flat();
      return { skin: [...body.skeleton.boneMatrices!], bind, index, posed, parts, role: body.skeleton.bones.map(b => b.name) };
    },
    triangles: Math.min(body.geometry.drawRange.count, body.geometry.index!.count) / 3,
    ...(male ? courier(root, materials) : dogs(root, face, corgi)),
    dispose: () => {
      materials.releaseTexture(texture);
      body.geometry.dispose();
      body.skeleton.dispose();
      texture.dispose();
      void registry.dispose();
    },
  };
}
