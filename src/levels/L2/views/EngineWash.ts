import {
  CatmullRomCurve3,
  CylinderGeometry,
  MeshLambertNodeMaterial,
  TubeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three/webgpu';
import type { Materials } from '../../../render/Materials';
import { paint } from '../../../render/district/signCanvas';
import type { StagedPose } from '../../../render/npc/RoutineProps';
import { WaterFlow } from '../../../render/npc/WaterFlow';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l2Truck } from '../data';
import { blankets, hosePath, hoseColor, hoseEnd, nozzle, standX, standZ, washKit } from './washKit';

const up = new Vector3(0, 1, 0);
const side = l2Truck.x + 1.06;
const rise = 0.105;
/** He stands turned away from the jet, so that the barrel crosses in front of his belly from under his left arm. */
const stagger = 0.64;
const dropSeconds = 0.46;
const panelZ = (t: number) => l2Truck.z + 1.96 + 1.1 * Math.sin(t * 0.93);
const panelY = (t: number) => 1.57 + 0.28 * Math.sin(t * 1.86 + 1.3);

/** The same clock drives the wrists, barrel and impact. Freeze the last aim before releasing the line. */
export function washPose(time: number, droppedFor: number) {
  const fall = Math.min(1, droppedFor / dropSeconds) ** 2;
  const impact = new Vector3(side, panelY(time), panelZ(time));
  const stance = Math.atan2(standZ - impact.z, impact.x - standX) + stagger;
  const forward = new Vector3(Math.cos(stance), 0, -Math.sin(stance));
  const right = new Vector3(Math.sin(stance), 0, Math.cos(stance));
  // The hose comes in from his left: the coupling sits outside that hip, clear of the coat, the thigh and the air pack.
  const coupling = new Vector3(standX, 0.62, standZ).addScaledVector(right, -0.36).addScaledVector(forward, 0.04);
  // The crew queues on the truck side of the stand. Let the slack pull the nozzle back behind their boots.
  coupling.lerp(new Vector3(standX - 0.16, 0.114, standZ + 0.84), fall);
  const direction = impact.clone().sub(coupling);
  // Aim up by the initial slope of the parabolic stream.
  direction.y += 4 * rise;
  direction
    .normalize()
    .lerp(new Vector3(-0.88, 0, -0.47), fall)
    .normalize();
  const tip = coupling.clone().addScaledVector(direction, 0.79);
  const yaw = Math.atan2(-direction.z, direction.x);
  const pose: StagedPose = {
    x: standX,
    y: 0.7,
    z: standZ,
    yaw: stance,
    // The left glove lies on the rear of the barrel, the right one holds it from the other side in front of the shutoff bail.
    bracedWrists: {
      L: coupling.clone().addScaledVector(direction, 0.16).addScaledVector(up, 0.1),
      R: coupling.clone().addScaledVector(direction, 0.4).addScaledVector(up, 0.03).addScaledVector(right, 0.12),
    },
  };
  return { impact, coupling, direction, tip, pose, yaw };
}

function puddle(c: CanvasRenderingContext2D) {
  const sky = c.createLinearGradient(0, 0, 240, 512);
  sky.addColorStop(0, '#25435fcc');
  sky.addColorStop(0.43, '#729dbcaa');
  sky.addColorStop(0.65, '#416585bb');
  sky.addColorStop(1, '#1c344fbb');
  c.beginPath();
  c.moveTo(112, 14);
  c.bezierCurveTo(189, 14, 131, 118, 212, 150);
  c.bezierCurveTo(302, 209, 157, 230, 198, 332);
  c.bezierCurveTo(258, 462, 94, 425, 93, 486);
  c.bezierCurveTo(20, 514, 14, 417, 49, 379);
  c.bezierCurveTo(91, 298, -26, 320, 29, 171);
  c.bezierCurveTo(59, 117, 41, 12, 112, 14);
  c.fillStyle = sky;
  c.shadowBlur = 17;
  c.shadowColor = '#101c3b';
  c.fill();
  c.clip();
  c.shadowBlur = 0;
  for (let i = 0; i < 145; i++) {
    c.fillStyle = ['#d3faff88', '#21355255', '#9dd2ff66', '#c3574644'][i % 4];
    c.fillRect(90 + Math.sin(i * 5.37) * 112, i * 3.48, 34 + Math.sin(i) * 32, 1 + (i % 3));
  }
}

export class EngineWash extends Group {
  readonly poses = new Map<number, StagedPose>();
  private settledAt?: number;
  private readonly nozzle: Mesh;
  private readonly kit: Mesh;
  private readonly blankets: Mesh;
  readonly props = new Map<number, 'bag' | 'coffee' | 'phone'>();
  private readonly spray = new WaterFlow(96);
  private readonly line: Mesh;
  private readonly hose = new InstancedMesh(
    new CylinderGeometry(0.052, 0.052, 1, 9),
    new MeshLambertNodeMaterial({ color: hoseColor, emissive: '#98550c' }),
    26,
  );
  private readonly bend = new CatmullRomCurve3([hoseEnd, new Vector3(), new Vector3(), new Vector3()]);
  private readonly wet = new Mesh(
    new PlaneGeometry(2.42, 4.86),
    new MeshBasicNodeMaterial({ map: paint(256, 512, puddle), transparent: true, depthWrite: false }),
  );
  private readonly mist = new Sprite(
    new SpriteMaterial({
      transparent: true,
      depthWrite: false,
      map: paint(96, 96, c => {
        const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
        g.addColorStop(0, '#d1f6ffba');
        g.addColorStop(0.45, '#82cdff66');
        g.addColorStop(1, '#c9ecff00');
        c.fillStyle = g;
        c.fillRect(0, 0, 96, 96);
      }),
    }),
  );
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly delta = new Vector3();
  private readonly q = new Quaternion();
  private readonly placement = new Matrix4();

  constructor(materials: Materials) {
    super();
    this.name = 'engine-wash';
    const finish = materials.fromVertexColors('rescue:wash');
    this.nozzle = new Mesh(nozzle(), finish);
    this.kit = new Mesh(washKit(), finish);
    this.blankets = new Mesh(blankets(), finish);
    this.line = new Mesh(new TubeGeometry(hosePath(), 96, 0.052, 9), this.hose.material);
    this.line.castShadow = this.hose.castShadow = true;
    this.add(this.line, this.blankets);
    this.kit.castShadow = this.nozzle.castShadow = true;
    this.wet.rotation.x = -Math.PI / 2;
    this.wet.position.set(side + 0.36, 0.021, l2Truck.z + 1.75);
    this.hose.frustumCulled = false;
    this.add(this.wet, this.kit, this.nozzle, this.hose, this.spray, this.mist);
    this.visible = false;
  }

  update(world: SimWorld) {
    const s = world.systems.missions?.state.l2;
    this.poses.clear();
    this.props.clear();
    this.visible = !!s;
    if (!s) return;
    this.blankets.visible = s.benchIds.every(id => {
      const e = world.entities.get(id);
      return e?.civilian?.state === 'calm' && !!e.civilian.activityUntil && !e.hidden;
    });
    if (s.phase === 'calm') {
      this.props.set(s.crewIds[0], 'coffee');
      this.props.set(s.crewIds[1], 'bag');
      this.props.set(s.crewIds[5], 'phone');
    }
    const id = s.crewIds[4],
      actor = world.entities.get(id);
    const working = s.phase === 'calm' && !!actor?.civilian && !actor.hidden && actor.civilian.state === 'calm';
    const time = (working ? world.tick : s.alarmAt) / 60;
    const elapsed = working ? 0 : s.alarmAt ? (world.tick - s.alarmAt) / 60 : 1;
    if (elapsed >= dropSeconds && this.settledAt === s.alarmAt) return;
    this.settledAt = elapsed >= dropSeconds ? s.alarmAt : undefined;
    const { pose, coupling, direction, tip, impact, yaw } = washPose(time, elapsed);
    if (working) this.poses.set(id, pose);
    this.nozzle.position.copy(coupling);
    this.nozzle.rotation.set(0, yaw, Math.asin(direction.y), 'YXZ');
    this.hoseBend(coupling, direction);
    this.mist.visible = this.spray.visible = working;
    if (!working) return;
    this.mist.position.copy(impact);
    this.mist.position.x += 0.15;
    this.mist.scale.setScalar(1.17 + 0.09 * Math.sin(time * 17));
    this.spray.count = 0;
    this.spray.arc(tip, impact, time, 0.053, rise);
    // Rebounding spray, followed by thin rivulets that lag the moving point of impact.
    for (let i = 0; i < 32; i++) {
      const t = (time * (1.7 + (i % 3) * 0.55) + i * 0.618) % 1;
      const angle = i * 2.4;
      this.delta.set(0.5, Math.sin(angle) - t, Math.cos(angle)).normalize();
      this.spray.drop(
        side + 0.04 + t * (0.13 + (i % 5) * 0.064),
        impact.y + 0.67 * t * (Math.sin(angle) - t * 0.6),
        impact.z + 0.74 * t * Math.cos(angle),
        0.035 - 0.021 * t,
        0.08 - 0.056 * t,
        this.delta,
      );
    }
    for (let i = 0; i < 20; i++) {
      const t = (time * 1.36 + i * 0.39) % 1,
        then = time - t / 1.36;
      const z = panelZ(then) + Math.sin(i * 3.7) * 0.29;
      this.spray.drop(side + 0.045 + t * 0.07, 0.06 + (panelY(then) - 0.06) * (1 - t * t), z, 0.014, 0.045 + 0.126 * t);
      if (t > 0.78) this.spray.drop(side + 0.2 + (t - 0.78), 0.053, z, 0.04, 0.032);
    }
    this.spray.finish();
  }

  private hoseBend(coupling: Vector3, direction: Vector3) {
    const points = this.bend.points;
    points[1].set(standX + 0.02, 0.078, standZ + 1.16);
    points[2].copy(coupling).addScaledVector(direction, -0.18);
    points[3].copy(coupling).addScaledVector(direction, 0.06);
    this.a.copy(hoseEnd);
    for (let i = 0; i < this.hose.count; i++) {
      this.bend.getPoint((i + 1) / this.hose.count, this.b);
      const length = this.delta.subVectors(this.b, this.a).length();
      this.q.setFromUnitVectors(up, this.delta.normalize());
      this.placement.compose(this.a.lerp(this.b, 0.5), this.q, this.delta.set(1, length + 0.013, 1));
      this.hose.setMatrixAt(i, this.placement);
      this.a.copy(this.b);
    }
    this.hose.instanceMatrix.needsUpdate = true;
    this.hose.frustumCulled = this.settledAt !== undefined;
    if (this.hose.frustumCulled) this.hose.computeBoundingSphere();
  }

  dispose() {
    this.spray.dispose();
    this.line.geometry.dispose();
    this.hose.dispose();
    this.hose.geometry.dispose();
    this.hose.material.dispose();
    this.kit.geometry.dispose();
    this.blankets.geometry.dispose();
    this.nozzle.geometry.dispose();
    this.wet.geometry.dispose();
    for (const m of [this.wet.material, this.mist.material]) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
