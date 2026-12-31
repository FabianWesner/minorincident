import { readFileSync } from 'node:fs';
import { RiderContacts } from '../../../src/render/characters/RiderContacts';
import { barCentres } from '../../../tools/filmmotion/crowd/street/bars';
import { Attack, preyOf } from '../../../tools/filmmotion/crowd/street/attacks';
import { Controls } from '../../../tools/filmmotion/crowd/street/controls';
import { cabinLens, RidePose, rides, type Cab } from '../../../tools/filmmotion/crowd/street/rides';
import type { CourierFrame } from '../../../src/render/characters/film/figureViews';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bicycleGeometry } from '../../../src/data/bicycleGeometry';
import { Seated } from '../../../tools/filmmotion/core/seated';
import { Rider, Transfer } from '../../../tools/filmmotion/core/rider';
import { expect, test } from 'vitest';
import { carton } from '../../../src/render/actions/carriedProps';
import { character } from '../../../tools/filmmotion/core/characters';
import { Figure } from '../../../tools/filmmotion/core/figure';
import { ease, qaxis, qrot } from '../../../tools/filmmotion/core/math';
import { B, buildSkeleton } from '../../../tools/filmmotion/core/skeleton';
import { World } from '../../../tools/filmmotion/core/world';

// A minimal standing rig, in metres. No dependency on the external film pack.
function standing(yaw: number) {
  const joints: string[] = [], parents: number[] = [], bind: number[][] = [];
  function bone(name: string, parent: string, x: number, y: number, z = 0) {
    parents.push(joints.indexOf(parent));
    joints.push(name);
    bind.push([x, y, z]);
  }
  bone('root', '', 0, 0);
  bone('hip', 'root', 0, 0.69);
  bone('torso', 'hip', 0, 0.75);
  bone('chest', 'torso', 0, 0.92);
  bone('neck', 'chest', 0, 1.05);
  bone('head', 'neck', 0, 1.1);
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1, x = sign * 0.102, leg = sign * 0.064;
    bone('arm' + side, 'chest', x, 0.99);
    bone('foreArm' + side, 'arm' + side, x, 0.82);
    bone('hand' + side, 'foreArm' + side, x, 0.685);
    bone('middle' + side, 'hand' + side, x, 0.61);
    bone('weaponSocket' + side, 'hand' + side, x, 0.622);
    bone('leg' + side, 'hip', leg, 0.665);
    bone('shin' + side, 'leg' + side, leg, 0.44);
    bone('foot' + side, 'shin' + side, leg, 0.104);
    bone('toe' + side, 'foot' + side, leg, 0.04, 0.122);
  }
  const s = buildSkeleton(joints, parents, bind, { position: [], index: [], weight: [] }, 60);
  const f = new Figure(s, character({ persona: 'warm' }), new World());
  for (let b = 0; b < 16; b++) f.drawn.set(qaxis([], 0, 1, 0, yaw), b * 4);
  f.skin.write(f.drawn, [2, 0.69, -1], f.solved.collar, [0, 0], [0, 0]);
  return f;
}

test('palms meet the taped sides, elbows stay behind and the exchange eases in and out', () => {
  const box = carton();
  box.computeBoundingBox();
  const width = box.boundingBox!.max.x;
  for (const yaw of [0, 1.3, -2.8]) {
    const f = standing(yaw), load = f.carried;
    const previous: number[][] = [];
    for (let tick = 0; tick <= 120; tick++) {
      const weight = ease(0, 26, tick) * ease(120, 87, tick);
      const offer = ease(0, 26, tick) * ease(54, 26, tick) + ease(60, 87, tick) * ease(114, 87, tick);
      const skin = load.carton(f.skin.hip, width, weight, offer);
      for (const [i, side] of ['L', 'R'].entries()) {
        const j = f.s.joints.indexOf('hand' + side), wrist = skin.place[j];
        if (previous[i]) expect(Math.hypot(...wrist.map((v, k) => v - previous[i][k]))).toBeLessThanOrEqual(0.03);
        previous[i] = wrist.slice();
        if (weight !== 1) continue;
        const sign = i ? -1 : 1;
        const target = qrot([], load.cartonTurn, [sign * width, -0.024, -0.013]);
        const palm = qrot([], skin.world[j], [-sign * 0.017, -0.063, 0]);
        expect(Math.hypot(...wrist.map((v, k) => v + palm[k] - target[k] - load.cartonAt[k]))).toBeLessThanOrEqual(0.015);
        const elbow = skin.place[f.s.joints.indexOf('foreArm' + side)];
        expect((wrist[0] - elbow[0]) * Math.sin(yaw) + (wrist[2] - elbow[2]) * Math.cos(yaw)).toBeGreaterThan(0);
      }
    }
  }
  box.dispose();
});

async function courierBike() {
  const bike = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(new Uint8Array(readFileSync('assets/veh.courier-bike/model.glb')).buffer, '')).scene;
  bike.scale.setScalar(bicycleGeometry.scale);
  bike.position.set(13, 0.1, -22);
  bike.rotation.set(0.18, 1.4, -0.07, 'YXZ');
  return bike;
}

test('both hands and soles follow a steering, rolling courier bike through a full revolution', async () => {
  const bike = await courierBike();
  const at = (name: string) => bike.getObjectByName(name)!.getWorldPosition(new Vector3()).toArray();
  const f = standing(0), { s } = f, rider = new Rider(s);
  s.radius[0] = 0.084;
  for (let n = 0; n <= 120; n++) {
    const phase = n * Math.PI / 60;
    bike.getObjectByName('crank')!.rotation.z = -phase;
    bike.getObjectByName('handlebar')!.rotation.y = 0.5 * Math.sin(phase * 2);
    const grips = [at('grip_l'), at('grip_r')], pedals = [at('pedal_l'), at('pedal_r')];
    const skin = rider.ride({ seat: at('seat'), orientation: bike.quaternion.toArray(), grips, pedals });
    for (const [i, side] of ['L', 'R'].entries()) {
      const joint = (name: string) => new Vector3().fromArray(skin.place[s.joints.indexOf(name + side)]);
      const palm = joint('weaponSocket');
      expect(palm.distanceTo(new Vector3().fromArray(grips[i]))).toBeLessThanOrEqual(0.015);
      const sole = joint('foot').add(new Vector3(s.mid, -s.ankle, 0).applyQuaternion(bike.quaternion));
      expect(sole.distanceTo(new Vector3().fromArray(pedals[i]))).toBeLessThanOrEqual(0.015);
      const local = (name: string) => bike.worldToLocal(joint(name));
      expect(local('foreArm').x).toBeLessThan(local('hand').x);
      const knee = local('shin');
      expect(knee.x).toBeGreaterThan(local('leg').x);
      expect(knee.z * (i ? 1 : -1)).toBeGreaterThan(0.1);
    }
  }
});

test('mount starts on the last parcel pose and dismount returns to the moving hands', async () => {
  const bike = await courierBike();
  const at = (name: string) => bike.getObjectByName(name)!.getWorldPosition(new Vector3()).toArray();
  const cycle = { seat: at('seat'), orientation: bike.quaternion.toArray(),
    grips: [at('grip_l'), at('grip_r')], pedals: [at('pedal_l'), at('pedal_r')] };
  for (const side of [-1, 1]) {
    const f = standing(0), transfer = new Transfer(f.s);
    const hip = bike.localToWorld(new Vector3(0, 0.69, side * 0.5)).toArray();
    const carry = f.carried.carton(hip, 0.15, 1, 0);
    transfer.draw(carry, hip, false, 0);
    const first = transfer.draw(f.skin, cycle.seat, true, 0, cycle)!;
    expect(first.hip).toEqual(hip);
    expect(first.local).toEqual(carry.local);
    const middle = transfer.draw(f.skin, cycle.seat, true, 0.5, cycle)!;
    expect(middle.local.every(Number.isFinite)).toBe(true);
    const hold = middle.local.slice(), raised = middle.hip.slice();
    const reverse = transfer.draw(carry, [0, 0, 0], false, 0.5, cycle)!;
    expect(reverse.hip).toEqual(raised);
    expect(reverse.local).toEqual(hold);
    const riding = transfer.draw(f.skin, cycle.seat, true, 1, cycle)!.local.slice();
    hip[0] += 0.2;
    expect(transfer.draw(carry, hip, false, 1, cycle)!.local).toEqual(riding);
    const last = transfer.draw(carry, hip, false, 0, cycle)!;
    expect(last.hip).toEqual(hip);
    expect(last.local).toEqual(carry.local);
  }
});

test('the crossing leg clears the saddle and lands on the final parking side', async () => {
  const bike = await courierBike();
  bike.rotation.set(0, 0, 0);
  const at = (name: string) => bike.getObjectByName(name)!.getWorldPosition(new Vector3()).toArray();
  const seat = at('seat');
  for (const landing of [-1, 1]) {
    const f = standing(Math.PI / 2), transfer = new Transfer(f.s);
    const cycle = { seat, landing, orientation: bike.quaternion.toArray(),
      grips: [at('grip_l'), at('grip_r')], pedals: [at('pedal_l'), at('pedal_r')] };
    const hip = [seat[0], 0.69, seat[2] + landing * 0.25];
    transfer.draw(f.skin, hip, true, 1, cycle);
    transfer.draw(f.skin, hip, false, 1, cycle);
    const raised = transfer.draw(f.skin, hip, false, 0.6, cycle)!;
    const foot = raised.place[f.s.joints.indexOf(landing > 0 ? 'footR' : 'footL')];
    expect(foot[1] - f.s.ankle).toBeGreaterThan(seat[1]);
    const step = transfer.draw(f.skin, hip, false, 0.3, cycle)!;
    const space = (seat[2] - step.hip[2]) * landing;
    expect(space).toBeGreaterThan(f.s.hipSide * 2);
    // A folded shin can sweep sideways with the heel trailing the ankle.
    expect(space - f.s.rear).toBeGreaterThan(f.s.shin);
  }
});

test('on a low seat the shoes reach the ground and the hands rest over the knees', () => {
  const { s } = standing(0), seated = new Seated(s);
  for (const yaw of [0, Math.PI / 2, -1.7]) {
    const turn = qaxis([], 0, 1, 0, yaw);
    const skin = seated.sit([2, 0.22, -1], turn, 0.22);
    for (const [i, side] of ['L', 'R'].entries()) {
      const joint = (name: string) => skin.place[s.joints.indexOf(name + side)];
      expect(joint('foot')[1] - s.ankle).toBeCloseTo(0, 5);
      const hand = s.joints.indexOf('hand' + side);
      const pad = qrot([], skin.world[hand], [i ? 0.017 : -0.017, s.grip[i][1], 0]);
      const knee = joint('shin');
      expect(Math.hypot(...joint('hand').map((x, k) => x + pad[k] - knee[k] - (k === 1 ? s.radius[B.shin[i]] : 0)))).toBeLessThan(0.015);
    }
  }
});

test('both hands hold the rim and soles meet the floor in a rotated cab', () => {
  const { s } = standing(0), controls = new Controls(s);
  for (const yaw of [0, -0.8, 2.4]) {
    const frame = qaxis([], 0, 1, 0, yaw), hip = [2, 1.4, -3];
    const pose = controls.hold(hip, frame, 0.42, qrot([], frame, [0, 0.28, 0.31]), 0.14, false);
    for (const [i, side] of ['L', 'R'].entries()) {
      const grip = pose.place[s.joints.indexOf('weaponSocket' + side)];
      const target = qrot([], frame, [i ? -0.14 : 0.14, 0.28, 0.31]);
      expect(Math.hypot(...grip.map((x, k) => x - hip[k] - target[k]))).toBeLessThan(0.001);
      expect(pose.place[s.joints.indexOf('foot' + side)][1] - s.ankle).toBeCloseTo(hip[1] - 0.42);
    }
  }
});

test('the coach release starts on the last moving seat and finishes at the new walking position', () => {
  const f = standing(0), ride = new RidePose(f.s), seat = new Object3D();
  const cab: Cab = { seat, driver: false, kind: 'coach', weight: 1 };

  seat.position.set(1, 1.64, -2);
  const sample = (tick: number, passenger?: Cab) => ride.draw(f.skin, f.skin.hip,
    { world: { tick, systems: {} }, alpha: 1 } as CourierFrame, passenger, false, 0, false)?.hip.slice() ?? f.skin.hip;
  expect(sample(20, cab)).toEqual(seat.position.toArray());
  seat.position.x += 0.2;
  const last = sample(21, cab);
  expect(last).toEqual(seat.position.toArray());
  expect(new Vector3(...sample(22)).distanceTo(seat.position)).toBeLessThan(0.03);
  expect(sample(42)[0]).toBeGreaterThan(last[0]);
  expect(sample(63)).toEqual(f.skin.hip);
});

test('Eyes starts with both palms on the steering bars even at zero transfer weight', async () => {
  const bike = await courierBike(), contacts = new RiderContacts();
  const f = standing(0), ride = new RidePose(f.s), bar = rides.bicycle;
  const frame = { world: { tick: 80, systems: {} }, alpha: 1 } as CourierFrame;
  f.s.radius[0] = 0.084;
  contacts.orientation.copy(bike.quaternion);
  for (const weight of [0, 0.25, 0.5, 1]) {
    bike.getObjectByName('handlebar')!.rotation.y = weight - 0.5;
    bike.getObjectByName('seat')!.getWorldPosition(contacts.seat);
    for (const side of ['L', 'R'] as const) {
      bike.getObjectByName('grip_' + side.toLowerCase())!.getWorldPosition(contacts[`hand${side}`]);
      bike.getObjectByName('pedal_' + side.toLowerCase())!.getWorldPosition(contacts[`foot${side}`]);
    }
    const pose = ride.draw(f.skin, f.skin.hip, frame, undefined, true, weight, true, undefined, contacts)!;
    const targets = barCentres(contacts, bar.forward, bar.inset, bar.lift);
    for (const [i, side] of ['L', 'R'].entries()) {
      const palm = new Vector3().fromArray(pose.place[f.s.joints.indexOf('weaponSocket' + side)]);
      expect(palm.distanceTo(new Vector3().fromArray(targets[i]))).toBeLessThanOrEqual(0.015);
    }
  }
});

test('a leap that is first seen in the tick in which its windup ends still has a time and a place', () => {
  const f = standing(0), now = 100, says = { on: 1, count: 3, side: 1, ended: -1, last: now + 20, reach: 0.9, pace: 7 / 60, held: 0 };
  const leap = new Attack(f, 3, 7, says, now, now), at = { x: f.skin.hip[0], z: f.skin.hip[2] - 3 };
  leap.step(now, at, preyOf(standing(0)), says, true, () => 1);
  expect(leap.due).toBeGreaterThanOrEqual(1);
  expect(leap.due).toBeLessThanOrEqual(20);
  expect(leap.off.every(Number.isFinite)).toBe(true);
});

test('in the seat of a vehicle that turns, the picture goes where she looks', () => {
  const seat = new Object3D(), camera = new PerspectiveCamera(), way = new Vector3();
  const cab = { seat, driver: false, kind: 'vehicle.fire-engine', weight: 1 } as unknown as Cab;
  const look = (yaw: number, glance?: { turn: number; down: number }) => {
    seat.rotation.y = yaw;
    seat.updateMatrixWorld();
    cabinLens(camera, cab, glance);
    camera.getWorldDirection(way);
    return { heading: Math.atan2(way.z, way.x), down: -Math.asin(way.y) };
  };
  for (const yaw of [0, 0.7]) {
    const ahead = look(yaw), right = look(yaw, { turn: 0.8, down: 0.2 });
    expect(right.heading - ahead.heading).toBeCloseTo(0.8, 4);
    expect(right.down - ahead.down).toBeCloseTo(0.2, 4);
  }
});
