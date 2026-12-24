import { afterEach, expect, test } from 'vitest';
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, MeshLambertNodeMaterial, Scene, Vector3 } from 'three/webgpu';
import { PartSurface, preparePartSurface } from '../../../src/render/characters/combat/PartSurface';
import { Lighting } from '../../../src/render/Lighting';
import { Materials } from '../../../src/render/Materials';
import { crowdSurfaceBindings } from '../../../src/render/characters/crowdTexture';
import { LooseParts } from '../../../src/render/characters/combat/LooseParts';
import { Wounds } from '../../../src/render/characters/combat/Wounds';
import { catalog } from '../../../src/data/actions/catalog';
import type { EntitySnapshot, GameEvent } from '../../../src/sim/world/types';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { SolidBox } from '../../../src/sim/world/SolidGeometry';
import type { LoosePart } from '../../../src/sim/combat/BodyDamage';
import type { CrowdClip } from '../../../src/render/assets/crowd';

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
});

function fixture(count = 1, high = true, part: LoosePart['part'] = 'head', overlay?: number[]) {
  const records = Array.from(
    { length: count },
    (_, i): LoosePart => ({
      id: i + 1,
      tick: overlay ? 118 : 1,
      owner: 2,
      attackId: 1,
      actionId: 'weapon.fire-axe',
      part,
      includes: [part],
      x: 1,
      y: 1,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
    }),
  );
  const original = structuredClone(records);
  const player = { transform: { x: 0, y: 0.7, z: 0 } };
  const walls: SolidBox[] = [];
  let blocked = false;
  const running = { LEFT: { def: catalog['weapon.kick'], aim: { x: 1, z: 0 }, id: 2, activeAt: 120, recoveryAt: 130, resolved: false } };
  const state = {
    tick: 118,
    entities: { get: () => player },
    systems: {
      combat: {
        damage: { body: { parts: records } },
        runner: { running },
        query: { clearDistance: (_: unknown, __: unknown, range: number) => (blocked ? 0 : range) },
      },
    },
    solids: { visitSolids: (_: unknown, __: unknown, ___: unknown, visit: (box: SolidBox) => void) => walls.forEach(visit) },
  };
  const surface = new BufferGeometry();
  surface.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 0.25, 0, 0.25, 0, 0]), 3));
  surface.computeVertexNormals();
  surface.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(1), 3));
  surface.setAttribute('_parts', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0]), 4));
  surface.setAttribute('_skin', new BufferAttribute(new Float32Array(12), 4));
  surface.setAttribute('_variant', new BufferAttribute(new Float32Array(4), 4));
  if (overlay) surface.setAttribute('_overlay', new BufferAttribute(new Float32Array(overlay), 4));
  const donor = new InstancedMesh(surface, new MeshLambertNodeMaterial(), 1);
  const matrices = new Float32Array(new Matrix4().elements);
  const clip = { parts: [part], matrices, binds: matrices } as CrowdClip;
  const pool = new LooseParts(state as unknown as SimWorld),
    wounds = new Wounds();
  pool.begin(true);
  pool.donor({ id: 2 } as EntitySnapshot, clip, donor, 0);
  function step(ticks = 1) {
    for (let i = 0; i < ticks; i++) {
      state.tick++;
      pool.begin(true);
      pool.finish(high, wounds);
    }
    const mesh = pool.mesh.children[0] as InstancedMesh;
    return Array.from({ length: mesh.count }, (_, i) => {
      const matrix = new Matrix4();
      mesh.getMatrixAt(i, matrix);
      return new Vector3().setFromMatrixPosition(matrix);
    });
  }
  cleanup.push(() => {
    pool.dispose();
    donor.dispose();
    donor.material.dispose();
    surface.dispose();
    wounds.dispose();
    expect(records).toEqual(original);
  });
  const start = step()[0];
  return {
    start,
    mesh: pool.mesh,
    surface,
    clip,
    player,
    step,
    state,
    attack: running.LEFT,
    walls,
    block: () => {
      blocked = true;
    },
    blast: (radius: number) =>
      pool.motion.blast({ type: 'explosion', tick: state.tick, position: { x: 0, y: 0.1, z: 0 }, radius } as Extract<
        GameEvent,
        { type: 'explosion' }
      >),
  };
}

test('a resolved kick launches, rolls to rest and permits another kick without changing the cut record', () => {
  const f = fixture();
  f.attack.resolved = true;
  f.step();
  const top = f.step(19)[0];
  expect(top.y).toBeGreaterThan(f.start.y + 0.4);
  const rest = f.step(160)[0];
  expect(rest.x).toBeGreaterThan(top.x + 1);
  expect(f.step(10)[0]).toEqual(rest);
  f.player.transform.x = rest.x - 1;
  Object.assign(f.attack, { id: 3, activeAt: f.state.tick + 1, recoveryAt: f.state.tick + 12 });
  expect(f.step(5)[0].x).toBeGreaterThan(rest.x);
});

test('foot contact nudges a resting head, with no impulse for standing still', () => {
  const f = fixture();
  for (let i = 0; i < 5; i++) {
    f.player.transform.x += 0.1;
    f.step();
  }
  const rest = f.step(100)[0];
  expect(rest.x).toBeGreaterThan(1.05);
  expect(rest.x).toBeLessThan(2);
  expect(f.step(10)[0]).toEqual(rest);
});

test('a bat needs reach, a clear segment and the hit cone, and gives a limb less impulse', () => {
  const head = fixture(),
    limb = fixture(1, true, 'armL'),
    miss = fixture(),
    wall = fixture(),
    far = fixture();
  for (const f of [head, limb, miss, wall, far]) Object.assign(f.attack, { def: catalog['weapon.bat'], resolved: true });
  miss.attack.aim.x = -1;
  wall.block();
  far.player.transform.x = -5;
  for (const f of [miss, wall, far]) expect(f.step(30)[0]).toEqual(f.start);
  const arm = limb.step(10)[0];
  expect(arm.x).toBeGreaterThan(1);
  expect(head.step(10)[0].x).toBeGreaterThan(arm.x);
});

test('solid prop contact reflects the rolling head, and blast impulse falls off with range', () => {
  const strong = fixture(),
    weak = fixture(),
    blocked = fixture();
  strong.blast(5);
  weak.blast(1.4);
  blocked.blast(5);
  blocked.walls.push({ x: 2, y: 1, z: 0, halfX: 0.1, halfY: 1, halfZ: 1 });
  expect(strong.step(15)[0].x).toBeGreaterThan(weak.step(15)[0].x);
  const bounced = blocked.step(14)[0];
  expect(bounced.x).toBeLessThan(1.72);
  expect(blocked.step(8)[0].x).toBeLessThan(bounced.x);
});

test.each([
  ['the raw ends of the body it left', [0.4, 0, 2.25 + 4, 0], [0.4, 0, 2, 0]],
  ['the dirt of the living', [0, 0, 0.5, 3], [0, 0, 0.5, 0]],
])('a loose piece and %s', (_, donor, piece) => {
  const f = fixture(1, true, 'legL', donor),
    { _overlay } = (f.mesh.children[0] as InstancedMesh).geometry.attributes;
  piece.forEach((v, i) => expect(_overlay.getComponent(0, i)).toBeCloseTo(v));
});

test('the eyes of a severed head go out within half a second', () => {
  const f = fixture(1, true, 'head', [0.4, 1, 1, 0]);
  const { _overlay } = (f.mesh.children[0] as InstancedMesh).geometry.attributes;
  f.step(10);
  const dimmed = _overlay.getY(0);
  expect(dimmed).toBeGreaterThan(0.3);
  expect(dimmed).toBeLessThan(1);
  f.step(25);
  expect(_overlay.getY(0)).toBe(0);
});

test.each([
  [true, 8],
  [false, 2],
] as const)('awake part budget on HIGH=%s', (high, cap) => {
  const f = fixture(10, high);
  f.blast(5);
  expect(f.step(3).filter(p => p.x > 1)).toHaveLength(cap);
});

test.each([false, true])('a detached piece reuses the warmed material and vertex layout across restores (UV %s)', uv => {
  const { surface, clip, state } = fixture();
  const scene = new Scene(),
    light = new Lighting(scene),
    materials = new Materials(light);
  const source = materials.world('picketWhite', 0, true);
  if (uv) surface.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
  surface.setIndex([0, 1, 2]);
  const warm = preparePartSurface(surface, source)!;
  scene.add(warm);
  expect(warm.visible).toBe(false);
  expect(warm.count).toBe(0);
  expect(preparePartSurface(surface, source)).toBeUndefined();
  const layout = (geometry: BufferGeometry) =>
    Object.entries(geometry.attributes).map(([name, a]) => [name, a.itemSize, 'data' in a ? [a.data.stride, a.offset] : null]);
  const binding = { bind: () => {}, textures: [] };
  crowdSurfaceBindings.set(surface, binding);
  let disposals = 0;
  (warm.material as MeshLambertNodeMaterial).addEventListener('dispose', () => disposals++);
  for (let i = 0; i < 2; i++) {
    const piece = new PartSurface(clip, surface, source, state.systems.combat.damage.body.parts[0]);
    expect(piece.mesh.material).toBe(warm.material);
    expect(layout(piece.mesh.geometry)).toEqual(layout(warm.geometry));
    expect(crowdSurfaceBindings.get(piece.mesh.geometry)).toBe(binding);
    piece.dispose();
    expect(disposals).toBe(0);
  }
  materials.dispose();
  light.dispose();
  expect(disposals).toBe(1);
  expect(warm.parent).toBeNull();
});
