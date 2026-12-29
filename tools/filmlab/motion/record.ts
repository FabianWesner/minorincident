// Plays today's courier with the game's own animation code (gaits, foot contacts, two-hand grip, gun aim, falls) without a browser
// and writes every joint of every 60 Hz frame: npx tsx tools/filmlab/motion/record.ts [clip]   -> mi-pixar/lab/motion/<clip>.json
// The set-up follows tools/playeranim/record.ts.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FileLoader, Matrix4, MeshLambertMaterial, Quaternion, SkinnedMesh, Texture, TextureLoader, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterView } from '../../../src/render/characters/CharacterView';
import type { SurvivorState } from '../../../src/data/survivor';
import { meleeMoves } from '../../../src/data/meleeCombos';
import { knockdownS } from '../../../src/data/motionTimings';
import type { Materials } from '../../../src/render/Materials';
import { aimMotion } from '../../../src/render/characters/motion/ranged';
import { courierGunHold, gunCarryElevation, gunHoldOffset } from '../../../src/render/characters/GunAim';

const out = '/Users/wesner/Workspace/mi-pixar/lab/motion';
mkdirSync(out, { recursive: true });
GLTFLoader.prototype.loadAsync = async path => {
  const b = readFileSync(`public${path}`);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
};
FileLoader.prototype.loadAsync = (async (path: string) => {
  const b = readFileSync(`public${path}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}) as never;
TextureLoader.prototype.loadAsync = async () => new Texture();
const material = () => Object.assign(new MeshLambertMaterial({ vertexColors: true }), { bloodCoverage: { value: 0 }, movingFigure: { value: 0 }, heroFigure: { value: 0 }, heroNightLift: { value: 0 } });
const materials = { fromVertexColors: material, fromColor: material, fromTexture: material, get: material, unique: material } as unknown as Materials;

const clips = ['idle', 'walk', 'run', 'bat', 'pistol', 'hurt', 'fall'] as const;
type Clip = (typeof clips)[number];
const speedOf: Partial<Record<Clip, number>> = { walk: 1.4, run: 4.5 };
for (const clip of clips) {
  if (process.argv[2] && process.argv[2] !== clip) continue;
  const view = new CharacterView();
  await view.init(materials, false, false, 'courier', true, undefined, ['female']);
  const c = view.characterFor('female')!, rig = c.rig;
  let body!: SkinnedMesh;
  c.model.traverse(o => o.name === 'skin_body' && (body = o as SkinnedMesh));
  view.updateMatrixWorld(true);
  const bones: Object3D[] = [...body.skeleton.bones, rig.weaponSocketL, rig.weaponSocketR].filter((b, i, a) => a.indexOf(b) === i);
  const p = new Vector3(), q = new Quaternion(), s = new Vector3(), m = new Matrix4(), inverse = new Matrix4();
  const sample = (origin: Object3D) => {
    inverse.copy(origin.matrixWorld).invert();
    return bones.flatMap(b => {
      m.multiplyMatrices(inverse, b.matrixWorld).decompose(p, q, s);
      return [...p.toArray(), ...q.toArray()].map(v => +v.toFixed(5));
    });
  };
  const rest = sample(view);
  const pose: SurvivorState = {
    variant: 'female', gearTier: 0, animation: 'idle', animationTick: 0, velocity: { x: 0, z: 0 }, grounded: true, invulnerableUntil: 0, checkpoint: { x: 0, y: 0.7, z: 0 }, diedAt: null,
  };
  const target = speedOf[clip] ?? 0, frames: number[][] = [], phases: number[] = [], notes: Record<string, number[]> = {};
  let speed = 0;
  const last = { idle: 50 + 188, walk: 420, run: 360, bat: 0, pistol: 190, hurt: 130, fall: 60 + Math.ceil(knockdownS * 60) + 30 }[clip];
  const moves = meleeMoves['weapon.bat'], batEnd = 61 + moves.reduce((n, v) => n + v.windup + v.active + v.recovery, 0);
  const first = target ? 180 : 50;
  for (let tick = 1; tick <= (clip === 'bat' ? batEnd + 25 : last); tick++) {
    speed += Math.min(target - speed, 9 / 60);
    view.position.x += speed / 60;
    view.face(0, tick / 60);
    pose.velocity = { x: speed, z: 0 };
    pose.animation = 'idle';
    delete pose.attack;
    delete pose.knockdown;
    if (clip === 'bat') {
      let start = 61;
      moves.forEach((v, combo) => {
        const end = start + v.windup + v.active + v.recovery;
        if (tick >= start && tick < end) {
          pose.animation = 'swing';
          pose.animationTick = start;
          pose.attack = { actionId: 'weapon.bat', combo, started: start, activeAt: start + v.windup, recoveryAt: start + v.windup + v.active, endsAt: end };
          if (tick === start + v.windup) (notes.hit ??= []).push(tick - first);
        }
        start = end;
      });
    }
    if (clip === 'hurt' && tick >= 60) {
      pose.animation = tick < 80 ? 'hurt' : 'idle';
      pose.animationTick = 60;
      if (tick >= 80) pose.animationTick = 80;
    }
    if (clip === 'fall' && tick >= 60 && tick < 60 + knockdownS * 60) {
      const until = 60 + Math.round(knockdownS * 60);
      pose.knockdown = { started: 60, until };
      pose.animation = 'knockdown';
      pose.animationTick = 60;
      // KeyframeAnimator splits the interval into fall, rest and rise by itself when it is told which half it is in.
      if (tick - 60 >= 87) {
        pose.animation = 'get-up';
        pose.animationTick = 60 + 87;
      }
    }
    view.update(pose, tick, 1);
    if (view.skinActive) view.applyRideContacts(undefined);
    if (clip === 'pistol') {
      // Carried, raised at 60, shots at 90, 110 and 130, lowered from 155 on.
      const ease = (a: number, b: number) => Math.min(1, Math.max(0, (tick - a) / (b - a)));
      const weight = ease(60, 72) * (1 - ease(155, 172)), shot = [90, 110, 130].filter(t => tick >= t).at(-1), age = shot === undefined ? Infinity : tick - shot;
      if (age === 0) (notes.shot ??= []).push(tick - first);
      const aim = aimMotion('weapon.handgun', age, weight, gunCarryElevation('wpn.pistol'));
      view.aimGun({ x: 1, z: 0 }, aim.elevation, aim.reach, weight > 0.001, gunHoldOffset('wpn.pistol'), courierGunHold('wpn.pistol', false, weight));
    }
    view.updateMatrixWorld(true);
    if (tick <= first) continue;
    frames.push(sample(view));
    phases.push(c.animator.phaseValue);
  }
  if (target) {
    // Exactly one turn of the gait, so that it loops.
    const wraps = phases.flatMap((v, i) => (i && v < phases[i - 1] - 0.5 ? [i] : []));
    frames.splice(wraps[1]);
    frames.splice(0, wraps[0]);
  }
  writeFileSync(`${out}/${clip}.json`, JSON.stringify({ clip, fps: 60, speed: target, joints: bones.map(b => b.name), rest, frames, notes }));
  console.log(clip, frames.length, 'frames', frames.length / 60, 's', JSON.stringify(notes));
}
