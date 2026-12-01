import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Group, MeshLambertMaterial, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterView } from '../../src/render/characters/CharacterView';
import { RiderContacts } from '../../src/render/characters/RiderContacts';
import { characterNodes, type SurvivorState, type SurvivorVariant } from '../../src/data/survivor';
import { meleeMoves } from '../../src/data/meleeCombos';
import type { Materials } from '../../src/render/Materials';
import type { CharacterRig } from '../../src/render/characters/rig';
import type { KeyframeAnimator } from '../../src/render/characters/KeyframeAnimator';

/** Record every 60 Hz pose, including transitions. Playback renders these exact
 * poses, allowing an honest before/after comparison after the implementation changes. */
export const scenarios = [
  'idle',
  'walk',
  'run',
  'start-stop',
  'turn90',
  'turn180',
  'pivot180',
  'run-turn180',
  'unarmed',
  'bat',
  'hurt',
  'bike',
] as const;
export type Scenario = (typeof scenarios)[number];
export type Frame = {
  tick: number;
  actor: number[];
  joints: Record<string, number[]>;
  bike: number[] | null;
  pedal: number;
  steer: number;
  clip: string;
  speed: number;
  phase: number;
  knees: number[];
  ankles: number[][];
  hips: number[][];
  pelvis: number[];
  cpuMs: number;
  chestPitch: number;
  headPitch: number;
  elbows: number[];
  yaw: number;
  feet?: { heel: number[]; toe: number[]; yaw: number }[];
};
export type Recording = {
  revision: string;
  label: string;
  variant: SurvivorVariant;
  skin: boolean;
  scenario: Scenario;
  fps: number;
  gaitSupport?: [number, number];
  frames: Frame[];
};
const out = process.argv[2] ?? 'test-results/player-anim/before';
const label = process.argv[3] ?? 'before';
const only = process.argv[4];
mkdirSync(out, { recursive: true });
const originalLoad = GLTFLoader.prototype.loadAsync;
GLTFLoader.prototype.loadAsync = async path => {
  const b = readFileSync(`public${path}`);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
};
const material = () => Object.assign(new MeshLambertMaterial({ vertexColors: true }), { bloodCoverage: { value: 0 } });
const materials = { fromVertexColors: material, fromColor: material, get: material, unique: material } as unknown as Materials;
const pack = (node: Object3D) => [...node.position.toArray(), ...node.quaternion.toArray()];
const point = (node: Object3D) => node.getWorldPosition(new Vector3());
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
try {
  for (const variant of ['female', 'male'] as const)
    for (const scenario of scenarios) {
      if (only && only !== scenario) continue;
      const character = new CharacterView();
      await character.init(materials, false, false, 'courier', !label.includes('rigid'));
      const c = (
        character as unknown as { characters: Map<string, { model: Group; rig: CharacterRig; animator: KeyframeAnimator }> }
      ).characters.get(variant)!;
      const r = c.rig;
      character.updateMatrixWorld(true);
      const sole = (point(r.footL).y - character.position.y) / character.scale.y;
      const pose: SurvivorState = {
        variant,
        gearTier: 0,
        animation: 'idle',
        animationTick: 0,
        velocity: { x: 0, z: 0 },
        grounded: true,
        invulnerableUntil: 0,
        checkpoint: { x: 0, y: 0.7, z: 0 },
        diedAt: null,
      };
      const bike = (await new GLTFLoader().loadAsync('/assets/models/veh.courier-bike.glb')).scene;
      bike.scale.setScalar(0.6);
      const contacts = new RiderContacts(),
        travel = new Vector3();
      const frames: Frame[] = [];
      let speed = 0,
        pedal = 0,
        yaw = 0;
      const duration = scenario === 'unarmed' ? 420 : scenario === 'bike' ? 420 : 300;
      for (let tick = 1; tick <= duration; tick++) {
        const t = tick / 60;
        let targetSpeed = scenario === 'walk' || scenario.startsWith('turn') ? 2 : scenario === 'run' ? 4.5 : 0;
        if (scenario === 'start-stop') targetSpeed = t < 0.5 || t >= 3 ? 0 : t < 1.6 ? 2 : 4.5;
        if (scenario === 'bike') targetSpeed = t >= 1.5 && t < 4.5 ? 4.5 : 0;
        if (t < 0.5) targetSpeed = 0;
        // Sim-like acceleration (playerMotionLimits: 9 m/s², run speed in ~0.5 s).
        speed += Math.sign(targetSpeed - speed) * Math.min(Math.abs(targetSpeed - speed), 9 / 60);
        // Turns follow the sim: keyboard turns at 4.5 rad/s (running 180° turn at 6 rad/s), travel follows the yaw.
        const turnTarget =
          scenario.startsWith('turn') && t >= 2.5
            ? scenario === 'turn90'
              ? Math.PI / 2
              : Math.PI
            : scenario === 'pivot180' && t >= 1
              ? Math.PI
              : scenario === 'run-turn180' && t >= 2.5
                ? Math.PI
                : 0;
        const turnRate = scenario === 'run-turn180' ? 6 : 4.5;
        yaw += Math.sign(turnTarget - yaw) * Math.min(Math.abs(turnTarget - yaw), turnRate / 60);
        if (scenario === 'run-turn180') targetSpeed = t < 0.5 ? 0 : t >= 2.5 && t < 2.9 ? 1.5 : 4.5;
        travel.x += (Math.cos(yaw) * speed) / 60;
        travel.z -= (Math.sin(yaw) * speed) / 60;
        character.position.copy(travel);
        character.face(yaw, t);
        pose.velocity = { x: Math.cos(yaw) * speed, z: -Math.sin(yaw) * speed };
        pose.animation = 'idle';
        delete pose.attack;
        if (scenario === 'unarmed' || scenario === 'bat') {
          const actionId = scenario === 'unarmed' ? 'weapon.fists' : 'weapon.bat',
            moves = meleeMoves[actionId];
          let start = 31;
          for (let i = 0; i < moves.length * 2; i++) {
            const m = moves[i % moves.length],
              end = start + m.windup + m.active + m.recovery;
            if (tick >= start && tick < end) {
              pose.animation = 'swing';
              pose.animationTick = start;
              pose.attack = {
                actionId,
                combo: i % moves.length,
                started: start,
                activeAt: start + m.windup,
                recoveryAt: start + m.windup + m.active,
                endsAt: end,
              };
              break;
            }
            start = end;
          }
        }
        if (scenario === 'hurt' && ((tick >= 60 && tick < 78) || (tick >= 120 && tick < 138))) {
          pose.animation = 'hurt';
          pose.animationTick = tick < 100 ? 60 : 120;
        }
        const riding = scenario === 'bike' && t >= 0.75 && t < 5.5,
          steer = riding && speed ? Math.sin(t * 2) * 0.3 : 0;
        pedal += (speed / 60) * 2;
        bike.position.copy(travel).add(new Vector3(0, 0, 0.3));
        bike.rotation.set(0, yaw, 0);
        bike.getObjectByName('crank')!.rotation.z = -pedal;
        bike.getObjectByName('handlebar')!.rotation.y = steer;
        bike.updateMatrixWorld(true);
        bike.getWorldQuaternion(contacts.orientation);
        for (const [a, b] of [
          ['seat', 'seat'],
          ['handL', 'grip_l'],
          ['handR', 'grip_r'],
          ['footL', 'pedal_l'],
          ['footR', 'pedal_r'],
        ] as const)
          bike.getObjectByName(b)!.getWorldPosition(contacts[a]);
        const started = performance.now();
        character.update(pose, tick, 1, riding ? { pedal, steer } : undefined);
        if (character.skinActive) character.applyRideContacts(riding ? contacts : undefined);
        else if (riding) {
          character.seatPelvis(contacts.seat, -0.04);
          character.holdHandlebar(contacts.handL, contacts.handR);
        }
        character.updateMatrixWorld(true);
        const cpuMs = performance.now() - started;
        const knees: number[] = [],
          hips: number[][] = [],
          ankles: number[][] = [];
        for (const side of ['L', 'R'] as const) {
          const hip = point(r[`leg${side}`]),
            knee = point(r[`shin${side}`]),
            foot = point(r[`foot${side}`]);
          hips.push(hip.toArray());
          ankles.push(foot.toArray());
          knees.push((knee.clone().sub(hip).angleTo(foot.clone().sub(knee)) * 180) / Math.PI);
        }
        const phase = (c.animator as unknown as { phase: number }).phase;
        const forward = new Vector3(1, 0, 0).applyQuaternion(character.quaternion);
        const pelvis = point(r.hip),
          chest = point(r.armL).add(point(r.armR)).multiplyScalar(0.5);
        const pitch = (p: Vector3) => {
          const d = p.sub(pelvis);
          return (Math.atan2(d.dot(forward), d.y) * 180) / Math.PI;
        };
        const feet = (['L', 'R'] as const).map(side => {
          const f = r[`foot${side}`],
            fwd = new Vector3(1, 0, 0).transformDirection(f.matrixWorld);
          return {
            heel: f.localToWorld(new Vector3(-0.05, -sole, 0)).toArray(),
            toe: f.localToWorld(new Vector3(0.085, -sole, 0)).toArray(),
            yaw: Math.atan2(-fwd.z, fwd.x),
          };
        });
        const elbows = (['L', 'R'] as const).map(
          side =>
            (point(r[`foreArm${side}`])
              .sub(point(r[`arm${side}`]))
              .angleTo(point(r[`hand${side}`]).sub(point(r[`foreArm${side}`]))) *
              180) /
            Math.PI,
        );
        frames.push({
          tick,
          actor: pack(character),
          joints: Object.fromEntries(characterNodes.map(n => [n, pack(r[n])])),
          bike: scenario === 'bike' ? pack(bike) : null,
          pedal,
          steer,
          clip: c.animator.clip,
          speed,
          phase,
          knees,
          hips,
          ankles,
          pelvis: pelvis.toArray(),
          chestPitch: pitch(chest),
          headPitch: pitch(point(r.head)),
          elbows,
          cpuMs,
          yaw,
          feet,
        });
      }
      const data: Recording = {
        revision,
        label,
        variant,
        skin: character.skinActive,
        scenario,
        fps: 60,
        gaitSupport: character.skinActive ? [0.52, 0.27] : [0.6, 0.5],
        frames,
      };
      writeFileSync(`${out}/${variant}-${scenario}.json`, JSON.stringify(data));
      const steady = frames.filter(f => f.tick > 90 && f.tick < 145);
      console.log(variant, scenario, 'skin', data.skin, 'knee max', Math.max(...steady.flatMap(f => f.knees)).toFixed(2));
      character.dispose();
    }
} finally {
  GLTFLoader.prototype.loadAsync = originalLoad;
}
