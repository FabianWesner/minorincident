import { catalog } from '../../../src/data/actions/catalog';
import { meleeChains } from '../../../src/data/meleeCombos';
import type { SurvivorState } from '../../../src/data/survivor';
import { readFileSync } from 'node:fs';
import { Box3, Group, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, test } from 'vitest';
import manifest from '../../../src/assets/manifest.json' with { type: 'json' };
import { boneClipping, boxOf, type Bone } from '../../../src/debug/scenelab/geometry';
import { GunAim, courierGunHold, gunCarryElevation, longGunHolds } from '../../../src/render/characters/GunAim';
import { shotgunPump } from '../../../src/render/actions/ShotgunPump';
import { aimMotion, handling } from '../../../src/render/characters/motion/ranged';
import { KeyframeAnimator } from '../../../src/render/characters/KeyframeAnimator';
import { skinClips } from '../../../src/render/characters/clips';
import { resolveRig } from '../../../src/render/characters/rig';
import { courierSkinHeight, heroineStandingHeight } from '../../../src/render/npc/figureHeight';
import { stripGlbTextures } from '../../../tools/assets/stripGlbTextures';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function model(id: string, low: boolean) {
  const def = manifest.find(a => a.id === id)!;
  const path = (low && def.lods?.lod1) || def.glb!;
  return (await loader.parseAsync(stripGlbTextures(readFileSync(path)), '')).scene;
}

const rigs = ['skin.courier.trellis', 'skin.courier-male.trellis'].flatMap(id => [true, false].map(low => ({ id, low })));
test.each(rigs)('$id low=$low maintains palm contact and clears chest and head', async ({ id, low }) => {
  const body = await model(id, low);
  const r = resolveRig(body, courierSkinHeight);
  body.scale.multiplyScalar(heroineStandingHeight / new Box3().setFromObject(body).getSize(new Vector3()).y);
  const animator = new KeyframeAnimator(r, skinClips, body);
  animator.update(
    {
      variant: id === 'skin.courier.trellis' ? 'female' : 'male',
      gearTier: 4,
      animation: 'idle',
      animationTick: 0,
      velocity: { x: 0, z: 0 },
      grounded: true,
      invulnerableUntil: 0,
      checkpoint: { x: 0, y: 0, z: 0 },
      diedAt: null,
    },
    3,
  );
  const aim = new GunAim(r.armR, r.foreArmR, r.handR, r.torso, [r.armL, r.foreArmL, r.handL], [r.weaponSocketR, r.weaponSocketL], r.head);
  const gripPose = () => [r.armR.position.z, r.armL.position.z, ...r.weaponSocketR.position.toArray(), ...r.weaponSocketR.quaternion.toArray()];
  const rest = gripPose();
  const holder = new Group();
  r.weaponSocketR.add(holder);
  for (const asset of Object.keys(longGunHolds)) {
    const hold = courierGunHold(asset)!;
    const prop = await model(asset, low);
    prop.position.sub(prop.getObjectByName('grip')!.getWorldPosition(new Vector3()));
    holder.clear().add(prop);
    holder.scale.setScalar(hold.scale);
    const poses = [gunCarryElevation(asset), 0].map(elevation => ({ elevation, reach: 0.995, grip: hold }));
    if (asset === 'wpn.shotgun') {
      const carry = aimMotion('weapon.shotgun', 60, 0, gunCarryElevation(asset));
      poses.push({ ...carry, grip: courierGunHold(asset, false, 0)! });
    }
    for (const { elevation, reach, grip } of poses) {
      body.updateMatrixWorld(true);
      aim.apply({ x: 1, z: 0 }, undefined, elevation, reach, true, 0, grip);
      expect(aim.contactGap, asset).toBeLessThan(0.001);
      body.updateMatrixWorld(true);
      const shoulders = r.armL.getWorldPosition(new Vector3()).lerp(r.armR.getWorldPosition(new Vector3()), 0.5);
      const chest: Bone = { name: 'torso', a: r.hip.getWorldPosition(new Vector3()).toArray(), b: shoulders.toArray(), radius: 0.13 };
      const head = r.head.getWorldPosition(new Vector3());
      const skull: Bone = { name: 'head', a: head.toArray(), b: head.add(new Vector3(0, 0.2, 0)).toArray(), radius: 0.16 };
      let meshes = 0;
      prop.traverse(node => {
        if (!(node instanceof Mesh)) return;
        meshes++;
        const position = node.geometry.getAttribute('position');
        const index = node.geometry.index;
        const tris = new Float32Array((index?.count ?? position.count) * 3);
        const point = new Vector3();
        for (let i = 0; i < tris.length / 3; i++)
          point
            .fromBufferAttribute(position, index ? index.getX(i) : i)
            .applyMatrix4(node.matrixWorld)
            .toArray(tris, i * 3);
        const hits = boneClipping([chest, skull], [{ id: asset, assetId: asset, tris, box: boxOf(tris) }], 0);
        expect(hits, asset).toEqual([]);
      });
      expect(meshes).toBeGreaterThan(0);
    }
    aim.resetGrip();
    expect(gripPose(), asset).toEqual(rest);
  }
});

test.each([false, true])('courier shotgun low=%s keeps the palm on the moving wood and leaves the shared model alone', async low => {
  const asset = 'wpn.shotgun';
  const original = await model(asset, low);
  const held = original.clone(true);
  held.position.sub(held.getObjectByName('grip')!.getWorldPosition(new Vector3()));
  const slide = shotgunPump(held);
  const carry = courierGunHold(asset, false, 0)!;
  const aim = courierGunHold(asset, false, 1)!;
  expect(longGunHolds[asset].courierScale).toBe(1);
  expect(carry.scale).toBe(1);
  expect(aim.scale).toBe(1);
  expect(courierGunHold(asset, true)).toBe(longGunHolds[asset]);
  expect(carry.drop).toBeGreaterThan(aim.drop);
  expect(carry.support).toEqual(aim.support);
  const meshes = (root: Group) => root.getObjectsByProperty('isMesh', true) as Mesh[];
  const shared = meshes(original);
  const wood = meshes(held).filter((mesh, i) => mesh.geometry !== shared[i].geometry);
  expect(wood.length).toBeGreaterThan(0);
  const point = new Vector3();
  for (const tick of [0, 23, 29]) {
    const cycle = handling('weapon.shotgun', tick, 0, 0, aim);
    slide.move(cycle.pumpTravel);
    const pump = new Box3();
    for (const mesh of wood) {
      const { index, attributes } = mesh.geometry;
      for (let i = 0; i < index!.count; i++) {
        point.fromBufferAttribute(attributes.position, index!.getX(i)).applyMatrix4(mesh.matrixWorld);
        if (point.x > 0.29) pump.expandByPoint(point);
      }
    }
    const palm = new Vector3().fromArray(cycle.grip!.support);
    expect(pump.min.x).toBeCloseTo(tick === 23 ? 0.302 : 0.345, 3);
    expect(pump.distanceToPoint(palm)).toBeLessThan(0.005);
    expect(palm.x - pump.min.x).toBeCloseTo(0.07, 3);
  }
  slide.dispose();
});

test.each(rigs)(
  '$id low=$low steps through pickups, hits and mobile attacks, including movement begun mid-gesture',
  async ({ id, low }) => {
    const body = await model(id, low);
    const rig = resolveRig(body, courierSkinHeight);
    body.scale.multiplyScalar(heroineStandingHeight / new Box3().setFromObject(body).getSize(new Vector3()).y);
    const parent = new Group().add(body);
    const animator = new KeyframeAnimator(rig, skinClips, body);
    const pose: SurvivorState = {
      variant: id.includes('male') ? 'male' : 'female',
      gearTier: 0,
      animation: 'idle',
      animationTick: 0,
      velocity: { x: 0, z: 0 },
      grounded: true,
      invulnerableUntil: 0,
      checkpoint: { x: 0, y: 0, z: 0 },
      diedAt: null,
    };
    let tick = 0;
    const exercise = (animation: SurvivorState['animation'], actionId?: string, combo = 0) => {
      const label = actionId ? actionId + '/' + combo : animation;
      pose.animation = animation;
      pose.animationTick = ++tick;
      pose.attack = actionId ? { actionId, combo, started: tick, activeAt: tick + 5, recoveryAt: tick + 8, endsAt: tick + 20 } : undefined;
      animator.update(pose, tick);
      const stride = [];
      for (let i = 0; i < 16; i++) {
        parent.position.x += 4.5 / 60;
        animator.update(pose, ++tick);
        stride.push(rig.footL.getWorldPosition(new Vector3()).x - rig.footR.getWorldPosition(new Vector3()).x);
      }
      expect(animator.clip, label).toBe('run');
      expect(Math.max(...stride) - Math.min(...stride), label).toBeGreaterThan(0.1);
    };
    for (const gesture of ['rack-grab', 'interact', 'equip', 'receive', 'hand-over', 'hurt'] as const) exercise(gesture);
    for (const { id, category } of Object.values(catalog)) {
      if (category === 'throwable' || category === 'ranged') exercise(category === 'throwable' ? 'throw' : 'shoot', id);
      if (category !== 'melee') continue;
      for (const [combo, beat] of (meleeChains[id] ?? ['swing']).entries()) {
        if (!/kick|knee|spinning/.test(beat)) exercise('swing', id, combo);
      }
    }
  },
);
