import { expect, test } from 'vitest';
import { Group, Quaternion, Vector3 } from 'three/webgpu';
import { Severed } from '../../../tools/filmmotion/crowd/street/severed';
import { Gore, type Piece } from '../../../tools/filmmotion/page/gore';
import { World } from '../../../tools/filmmotion/core/world';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { SolidBox } from '../../../src/sim/world/SolidGeometry';
import type { LoosePart } from '../../../src/sim/combat/BodyDamage';

const ground = new World();
/** A round head that lies on the ground. */
function head(x: number, z = 0): Piece {
  const points = Array.from({ length: 42 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 42, r = Math.sqrt(1 - y * y);
    return new Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r).multiplyScalar(0.17);
  });
  const at = new Vector3(x, 0.17, z);
  return { limb: 'head', mesh: new Group(), x: at, was: at.clone(), q: new Quaternion(), wasQ: new Quaternion(), v: new Vector3(), w: new Vector3(), points, size: new Vector3(0.17, 0.17, 0.17), still: 1, down: 0 };
}
function stage() {
  const parts: LoosePart[] = [], walls: SolidBox[] = [], player = { transform: { x: 0, y: 0.7, z: 0 } };
  const listeners: ((e: unknown) => void)[] = [];
  const state = {
    tick: 100,
    entities: { get: () => player },
    events: { on: (_: string, f: (e: unknown) => void) => (listeners.push(f), () => {}) },
    solids: { visitSolids: (_a: unknown, _r: number, _e: unknown, f: (b: SolidBox) => void) => walls.forEach(f) },
    systems: { combat: { damage: { body: { parts } }, runner: { running: {} }, query: { clearDistance: (_a: unknown, _d: unknown, far: number) => far } } },
  };
  const severed = new Severed(state as unknown as SimWorld), gore = new Gore();
  const run = (ticks: number, stride = 0) => {
    for (let k = 0; k < ticks; k++) {
      state.tick++;
      player.transform.x += stride;
      severed.step([{ d: { gore } }]);
      gore.tick(1 / 60, ground);
    }
  };
  return { state, parts, walls, player, severed, gore, run, blast: (x: number) => listeners.forEach(f => f({ type: 'explosion', tick: state.tick, position: { x, y: 0.2, z: 0 }, radius: 4 })) };
}

test('a head lies still until she walks into it, then it rolls on ahead of her', () => {
  const s = stage(), piece = head(1.2);
  s.gore.pieces.push(piece);
  s.run(30);
  expect(piece.x.x).toBeCloseTo(1.2, 6);
  s.run(40, 0.03);
  expect(piece.x.x).toBeGreaterThan(1.4);
  expect(piece.x.y).toBeGreaterThan(0.1);
  s.run(400);
  expect(s.gore.rests).toBe(true);
});
test('a blast throws it, and a wall stops it', () => {
  const s = stage(), piece = head(2);
  s.gore.pieces.push(piece);
  s.walls.push({ x: 3.2, y: 1, z: 0, halfX: 0.2, halfY: 1, halfZ: 5, yaw: 0 } as SolidBox);
  s.run(2);
  s.state.tick++;
  s.blast(1);
  let far = 0;
  for (let k = 0; k < 200; k++) { s.run(1); far = Math.max(far, piece.x.x); }
  expect(far).toBeGreaterThan(2.3);
  expect(far).toBeLessThan(3.01);
});
test('whoever comes back into the picture finds a limb where it lay, and one never seen beside the body', () => {
  const s = stage(), piece = head(4, 1);
  s.gore.pieces.push(piece);
  const cut = { owner: 7, part: 'head', tick: 50, x: 1, y: 1.4, z: 0, vx: 2, vy: 1, vz: 0 } as LoosePart;
  s.parts.push(cut, { ...cut, owner: 8, part: 'handL' } as LoosePart);
  s.severed.leave(7, s.gore);
  expect(s.severed.find(7, 'head')).toMatchObject({ x: { x: 4, z: 1 }, lies: true });
  // Another cut after a checkpoint is another piece.
  cut.tick = 60;
  expect(s.severed.find(7, 'head')).toMatchObject({ x: { x: 1.6 }, lies: false });
  expect(s.severed.find(8, 'foreArmL')).toMatchObject({ x: { x: 1.6 }, lies: false });
  // The dead a level is dressed with have lost theirs long ago.
  expect(s.severed.find(9, 'head')).toBeUndefined();
  s.gore.settle(s.severed.find(8, 'foreArmL')!, ground);
  expect(piece.still).toBe(1);
  expect(piece.x.y).toBeGreaterThan(0.12);
  expect(piece.x.y).toBeLessThan(0.2);
});
