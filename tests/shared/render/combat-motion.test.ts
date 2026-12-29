import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import deliveries from '../../../src/assets/civilianBakes.json' with { type: 'json' };
import { decodeCivilianBake } from '../../../src/render/assets/civilianBakeData';
import { framesPerClip, infectedClips } from '../../../src/render/characters/crowdClipNames';
import { fitFigure } from '../../../src/render/characters/fitFigure';
import type { BodyPart } from '../../../src/sim/body/bodyState';
import { fallPosition } from '../../../src/render/characters/combat/Fall';
import { FallContacts } from '../../../src/render/characters/combat/FallContacts';
import { Physics } from '../../../src/physics/Physics';
import { JointOffsets } from '../../../src/render/characters/combat/JointOffsets';
import { meleePose } from '../../../src/render/characters/combat/Melee';
import { expect, test, vi } from 'vitest';
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, MeshLambertNodeMaterial, Vector3 } from 'three/webgpu';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../src/sim/world/types';
import type { LoosePart, ResolvedHit } from '../../../src/sim/combat/BodyDamage';
import { EventBus } from '../../../src/core/EventBus';
import { CombatMotion } from '../../../src/render/characters/combat/CombatMotion';
import type { CharacterRig } from '../../../src/render/characters/rig';
import { CrowdPosePalette } from '../../../src/render/characters/CrowdPosePalette';
import { foldCuts, removedJoints } from '../../../src/render/characters/combat/ChangedBody';
import { impact, type Hit } from '../../../src/render/characters/combat/Impact';
import { LooseParts } from '../../../src/render/characters/combat/LooseParts';
import { Rising } from '../../../src/render/characters/combat/Rising';
import { Wounds } from '../../../src/render/characters/combat/Wounds';

function palette() {
  const parts = ['torso', 'armL', 'foreArmL', 'handL', 'armR'];
  const matrices = new Float32Array(parts.flatMap((_, i) => new Matrix4().makeTranslation(i, 1, 0).elements));
  const binds = new Float32Array(parts.flatMap(() => new Matrix4().elements));
  return new CrowdPosePalette({ parts, matrices, frames: 1, binds, duration: 1 }, 2);
}
function victim() {
  return { id: 2, transform: { yaw: 0 }, body: { v: 1, missing: ['foreArmL'], wounds: [] } } as unknown as EntitySnapshot;
}

test('forearm cuts preserve the elbow pivot and the opposite hand side, including through palette blends', () => {
  const poses = palette(),
    e = victim();
  const blend = poses.sample(e.id, 'idle', 0, 0);
  const frame = foldCuts(e, poses, 0, blend);
  const part = (index: number) => poses.part(frame, ...blend, index, new Matrix4());
  expect(part(1).elements[12]).toBe(1);
  expect(part(2).elements[12]).toBe(2);
  expect(part(3).elements[12]).toBe(2);
  expect(part(3).determinant()).toBeCloseTo(1e-9, 12);
  expect(part(4).elements[12]).toBe(4);
  expect(part(4).determinant()).toBe(1);
  expect(poses.clip.matrices[3 * 16 + 12]).toBe(3);
  poses.texture.dispose();
});

test('resolved direction, side, held weapon and recovery override inference', () => {
  const hit = { tick: 20, type: 'combat.hit', actionId: 'weapon.fists', damageType: 'melee' } as Hit;
  const resolved = {
    held: 'weapon.machete',
    strength: 'medium',
    outcome: 'downed',
    recoverAt: 33,
    landing: { yaw: Math.PI / 2 },
    direction: { x: 1, y: 0, z: 0 },
    side: 'L',
    zone: 'legL',
  } as ResolvedHit;
  const before = structuredClone(resolved);
  expect(impact(hit, victim(), resolved)).toMatchObject({ zone: 'leg', side: -1, family: 'slash', until: 33, lateral: 1 });
  expect(resolved).toEqual(before);
});

test('get-up keeps the corpse pose on the reserved footprint without sliding', () => {
  const e = victim(),
    poses = palette(),
    rise = new Rising();
  const blend = poses.sample(e.id, 'death-side', 0, 0);
  e.infected = { state: 'dead', recoverAt: 180 } as EntitySnapshot['infected'];
  const rest = new Matrix4().makeRotationY(0.65).setPosition(2, 0, 4);
  const frame = poses.correct(e.id, 0, ...blend, row => {
    row[13] = 0.3;
  });
  rise.blend(e, 179, poses, frame, blend, rest);
  e.infected!.state = 'idle';
  e.combat = { reaction: { started: 138, until: 240, heavy: true } } as EntitySnapshot['combat'];
  const transform = new Matrix4();
  const first = rise.blend(e, 180, poses, 0, blend, transform);
  expect(poses.part(first, ...blend, 0, new Matrix4()).elements[13]).toBeCloseTo(0.3);
  expect(transform.elements[0]).toBeCloseTo(Math.cos(0.65));
  for (let tick = 180; tick < 240; tick++) {
    rise.blend(e, tick, poses, 0, blend, transform.identity());
    expect([transform.elements[12], transform.elements[14]]).toEqual([0, 0]);
  }
  expect(rise.blend(e, 240, poses, 0, blend, transform.identity())).toBe(0);
  expect(transform.elements[12]).toBe(0);
  poses.texture.dispose();
});

test('body marks and metal survive a switch to a static page, respect gore Off and do not mark a lost segment', () => {
  const e = victim(),
    poses = palette(),
    wounds = new Wounds();
  e.body!.lodged = { zone: 'torso', actionId: 'weapon.nail-gun', tick: 12 };
  e.body!.wounds = [
    { type: 'cut', count: 1, zone: 'armL', heightM: 0.95, tick: 11 },
    { type: 'bullet', count: 1, zone: 'torso', heightM: 1.15, tick: 12 },
  ];
  const expected = structuredClone(e.body);
  wounds.begin(true, true, false);
  wounds.crowd(e, poses, 0, poses.sample(e.id, 'idle', 0, 0), new Matrix4());
  expect(wounds.mesh.count).toBe(3);
  const before = wounds.mesh.instanceMatrix.array.slice(0, 48);
  wounds.clear();
  wounds.begin(false, true, false);
  wounds.frozen(e, poses.clip, 0, new Matrix4());
  expect(wounds.mesh.count).toBe(3);
  expect(wounds.mesh.instanceMatrix.array.slice(0, 48)).toEqual(before);
  wounds.begin(false, false, false);
  wounds.frozen(e, poses.clip, 0, new Matrix4());
  expect(wounds.mesh.count).toBe(0);
  expect(e.body).toEqual(expected);
  poses.texture.dispose();
  wounds.dispose();
});

test.each([0, 0.12])('a loose part clears a %s m curb and restores to the identical resting vertices', curb => {
  const e = victim(),
    poses = palette();
  const part: LoosePart = {
    id: 1,
    tick: 5,
    owner: e.id,
    attackId: 1,
    actionId: 'weapon.fire-axe',
    part: 'foreArmL',
    includes: ['foreArmL'],
    x: 0,
    y: 1,
    z: 0,
    vx: 3,
    vy: 2,
    vz: 0,
    yaw: 0,
  };
  const state = {
    tick: 5,
    entities: { get: () => ({ transform: { x: 0, z: 0 } }) },
    systems: {
      combat: { damage: { body: { parts: [part] } }, query: { clearDistance: () => 1.1 } },
      districts: { supportBelow: (_x: number, z: number) => (z > 0.05 ? curb : 0) },
    },
  };
  const pool = new LooseParts(state as unknown as SimWorld);
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 0.2, 0, 0.1, 0, 0]), 3));
  shape.computeVertexNormals();
  shape.setAttribute('color', new BufferAttribute(new Float32Array(9).fill(1), 3));
  shape.setAttribute('_parts', new BufferAttribute(new Float32Array([2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0]), 4));
  shape.setAttribute('_skin', new BufferAttribute(new Float32Array(12), 4));
  const tint = [1024.5, 6, 8, 28];
  const overlay = [0.4, 1, 2, 0];
  shape.setAttribute('_variant', new BufferAttribute(new Float32Array(tint), 4));
  shape.setAttribute('_overlay', new BufferAttribute(new Float32Array(overlay), 4));
  const source = new InstancedMesh(shape, new MeshLambertNodeMaterial(), 1);
  const wounds = new Wounds();
  const sample = () => {
    pool.begin(true);
    pool.donor(e, poses.clip, source, 0);
    wounds.begin(true, true, false);
    pool.finish(true, wounds);
    expect(pool.vertices).toBe(3);
    const mesh = pool.mesh.children[0] as InstancedMesh;
    const { _variant, _overlay, position } = mesh.geometry.attributes;
    expect(Array.from(_variant.array.slice(0, 4))).toEqual(tint);
    expect(Array.from(_overlay.array.slice(0, 4))).toEqual(
      // The light of the eyes goes out within half a second; everything else stays as it was cut off.
      [overlay[0], Math.max(0, 1 - (state.tick - part.tick) / 30), overlay[2], overlay[3]].map(Math.fround),
    );
    expect(wounds.mesh.count).toBe(1);
    const matrix = new Matrix4();
    mesh.getMatrixAt(0, matrix);
    return [0, 1, 2].flatMap(i => new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix).toArray());
  };
  const start = sample();
  for (state.tick = 6; state.tick < 70; state.tick++) {
    const bounce = sample();
    for (const i of [0, 3, 6])
      expect(bounce[i + 1]).toBeGreaterThanOrEqual(state.systems.districts.supportBelow(bounce[i], bounce[i + 2]) - 1e-6);
  }
  state.tick = 130;
  const rest = sample();
  expect(rest).not.toEqual(start);
  if (curb === 0) expect(Math.min(rest[1], rest[4], rest[7])).toBeCloseTo(0);
  else expect(Math.min(...[0, 3, 6].map(i => rest[i + 1] - state.systems.districts.supportBelow(rest[i], rest[i + 2])))).toBeCloseTo(0);
  expect(Math.max(rest[0], rest[3], rest[6])).toBeLessThan(1.11);
  pool.clear();
  state.tick += 900;
  expect(sample()).toEqual(rest);
  pool.dispose();
  source.dispose();
  source.material.dispose();
  wounds.dispose();
  shape.dispose();
  poses.texture.dispose();
});

test.each(['inf.mega-alpha', 'inf.armored-football', 'inf.suburban-mom', 'inf.skater'])(
  '%s crawls on the nearest surviving support without moving the sim',
  id => {
    const bytes = gunzipSync(readFileSync('public' + (deliveries as Record<string, string>)[`${id}:lod0:infected`]));
    const { geometry, clip } = fitFigure(decodeCivilianBake(Uint8Array.from(bytes).buffer), id);
    const { position, _parts } = geometry.attributes,
      point = new Vector3(),
      crawl = infectedClips.indexOf('crawl') * framesPerClip;
    for (const missing of [
      ['legL', 'shinR'],
      ['legL', 'shinR', 'foreArmL'],
    ] as BodyPart[][]) {
      const poses = new CrowdPosePalette(clip, 1),
        e = victim();
      e.body!.missing = missing;
      e.infected = { state: 'chase', legLost: true } as EntitySnapshot['infected'];
      const source = structuredClone(e);
      const gone = removedJoints(missing).map(name => clip.parts.indexOf(name));
      for (let k = 0; k < framesPerClip; k += 3) {
        const blend = poses.sample(e.id, 'crawl', crawl + k, 0);
        const frame = foldCuts(e, poses, crawl + k, blend);
        const row = clip.parts.map((_, part) => poses.part(frame, ...blend, part, new Matrix4()).multiply(new Matrix4().fromArray(clip.binds!, part * 16)));
        // Whatever is left of the drawn body touches the road: one support gone must not leave it hanging on nothing.
        let low = Infinity;
        for (let i = 0; i < position.count; i++) {
          const part = _parts.getX(i);
          if (gone.includes(part) || _parts.getW(i) >= 1024) continue;
          low = Math.min(low, point.fromBufferAttribute(position, i).applyMatrix4(row[part]).y);
        }
        // The fitted height is 20 mm; the loose skirt hem of the suburban mom reaches 31 mm.
        expect(low, `${missing.join()} frame ${k}`).toBeLessThan(0.034);
        expect(low, `${missing.join()} frame ${k}`).toBeGreaterThan(-0.03);
      }
      expect(e).toEqual(source);
      poses.texture.dispose();
    }
    geometry.dispose();
  },
);

function emitCourierHit(world: { tick: number }, events: EventBus<GameEvent>, player: EntitySnapshot, tick: number, attackId: number) {
  world.tick = tick;
  events.emit({
    type: 'combat.hit',
    tick,
    attackId,
    actionId: 'weapon.fire-axe',
    sourceId: 2,
    targetId: 1,
    position: { ...player.transform },
    direction: { x: 1, z: 0 },
    amount: 10,
    damageType: 'melee',
  } as GameEvent);
  events.emit({
    type: 'combat.resolved',
    tick,
    attackId,
    actionId: 'weapon.fire-axe',
    sourceId: 2,
    targetId: 1,
    damageType: 'melee',
    zone: 'head',
    side: 'C',
    heightM: 1.6,
    point: { x: 0, y: 1.2, z: 0 },
    direction: { x: 1, y: 0, z: 0 },
    distanceM: 1,
    prone: false,
    ground: false,
    blocked: false,
    glancing: false,
    amount: 10,
    fraction: 0.1,
    strength: 'medium',
    outcome: 'hurt',
    displacement: { x: 0, z: 0 },
    landing: { x: 0, y: 0.7, z: 0, yaw: 0 },
  } as unknown as GameEvent);
}

test('a courier hit wound clears on death, kept-world respawn and checkpoint restore and never becomes a cut cap', () => {
  const events = new EventBus<GameEvent>(event => event);
  const player = {
    id: 1,
    kind: 'player',
    archetype: 'player',
    faction: 'player',
    health: { current: 100, max: 100 },
    transform: { x: 0, y: 0.7, z: 0, yaw: 0 },
    survivor: {
      variant: 'female',
      gearTier: 0,
      animation: 'idle',
      animationTick: 0,
      velocity: { x: 0, z: 0 },
      grounded: true,
      invulnerableUntil: 0,
      checkpoint: { x: 0, y: 0.7, z: 0 },
      diedAt: null as number | null,
    },
    combat: { radius: 0.35, armor: 0, shield: false, staggerUntil: 0, attacking: false, damageMultiplier: 1, statuses: [] },
  } as unknown as EntitySnapshot;
  const entities = new Map<number, EntitySnapshot>([[1, player]]);
  const world = {
    tick: 10,
    events,
    entities: { restoreEpoch: 0, get: (id: number) => entities.get(id), iterate: () => entities.values() },
    systems: { combat: { damage: { body: { parts: [] } } } },
  } as unknown as SimWorld;
  const motion = new CombatMotion(world);
  for (const type of ['combat.hit', 'combat.resolved'] as const) events.on(type, event => motion.receive(event));
  const rig = {
    head: { updateWorldMatrix() {}, matrixWorld: new Matrix4().makeTranslation(0, 1.4, 0) },
    torso: { updateWorldMatrix() {}, matrixWorld: new Matrix4().makeTranslation(0, 1, 0) },
  } as unknown as CharacterRig;
  const draw = () => {
    motion.wounds.mesh.count = 0;
    motion.wounds.courier(rig);
    return motion.wounds.mesh.count;
  };
  const hit = (tick: number, attackId: number) => {
    emitCourierHit(world, events, player, tick, attackId);
    motion.advance(false, true, false, false);
  };
  const state = () => {
    const s = motion.snapshot();
    return { looseVertices: s.looseVertices, woundInstances: s.woundInstances };
  };
  const fresh = state();
  // A live courier keeps only her latest wound patch; no seam/cut-surface cap is written for her.
  hit(10, 1);
  expect(draw(), 'the live courier shows the head wound patch').toBe(1);
  expect(motion.wounds.mesh.geometry.attributes.cutSurface.getX(0), 'a wound patch, never a cut seam/cap').toBe(0);
  expect((motion.wounds.mesh.children[0] as InstancedMesh).count, 'no lodged nail on the courier').toBe(0);
  expect(player.body, 'the courier has no BodyState').toBeUndefined();
  // Kept-world death and respawn (same restoreEpoch): the patch must disappear.
  player.health.current = 0;
  player.survivor!.diedAt = 10;
  events.emit({ type: 'player.died', tick: 10, id: 1 });
  motion.advance(false, true, false, false);
  expect(draw(), 'no wound is drawn after death').toBe(0);
  player.health.current = 100;
  player.survivor!.diedAt = null;
  world.tick = 130;
  events.emit({ type: 'player.respawned', tick: 130, id: 1 });
  events.emit({ type: 'checkpoint.restored', tick: 130, id: 'start' });
  motion.advance(false, true, false, false);
  expect(draw(), 'kept-world respawn leaves no wound patch').toBe(0);
  expect(state(), 'the courier render state equals a fresh one').toEqual(fresh);
  expect(motion.parts.mesh.children, 'no loose body parts').toEqual([]);
  // Checkpoint restore (restoreEpoch bump) clears a later hit too.
  hit(131, 2);
  expect(draw()).toBe(1);
  world.entities.restoreEpoch++;
  world.tick = 132;
  motion.advance(false, true, false, false);
  expect(draw(), 'checkpoint restore leaves no wound patch').toBe(0);
  expect(state()).toEqual(fresh);
  motion.dispose();
});

test('the hips reach a blocked fall contact on its tick and return to the resolved landing', () => {
  const fall = {
    from: { x: 1, z: 2 },
    direction: { x: 1, z: 0 },
    started: 12,
    landsAt: 51,
    travelM: 4,
    supine: true,
    landing: { x: 2.5, y: 0, z: 2, yaw: Math.PI },
    reboundM: 0.5,
    contact: { kind: 'wall' as const, tick: 31, point: { x: 3.35, y: 0, z: 2 }, normal: { x: -1, z: 0 } },
  };
  const out = { x: 0, z: 0 };
  const before = structuredClone(fall);
  for (const [tick, x] of [
    [12, 1],
    [31, 3],
    [41, 2.75],
    [51, 2.5],
  ]) {
    fallPosition(fall, tick, out);
    expect(out).toEqual({ x, z: 2 });
  }
  expect(fall).toEqual(before);
  fallPosition({ ...fall, contact: undefined, reboundM: undefined }, 31.5, out);
  expect(out).toEqual({ x: 1.75, z: 2 });
});

test('a rotated thin rail stops the whole skull on the approach side, including when a frozen landing skips contact', async () => {
  await new Physics().init();
  const yaw = 0.63;
  const rail = { x: 0, y: 0.6, z: 0, yaw, halfX: 2, halfY: 0.6, halfZ: 0.04 };
  const solids = {
    visitSolids: (_at: unknown, _r: number, _e: unknown, visit: (box: typeof rail, id: string) => void) => visit(rail, 'rail'),
  };
  const contacts = new FallContacts({ solids, tick: 100 } as unknown as SimWorld);
  const e = victim();
  e.body!.lying = { at: 30, supine: true };
  const source = structuredClone(e);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const parts = ['hip', 'torso', 'head'];
  const matrices = new Float32Array([0, 0.45, 0.95].flatMap(z => new Matrix4().makeTranslation(0, 0.3, z).elements));
  const poses = new CrowdPosePalette({ parts, matrices, frames: 1, duration: 1 }, 2);
  const landing = new Matrix4().makeRotationY(yaw).setPosition(-0.65 * Math.sin(yaw), 0, -0.65 * Math.cos(yaw));
  try {
    const active = landing.clone();
    contacts.crowd(e, poses, 0, [0, 1], active, false);
    expect(warn).not.toHaveBeenCalled();
    const local = new Matrix4().makeRotationY(-yaw).multiply(active);
    expect(local.elements[14] + 0.95 + 0.2).toBeLessThan(-rail.halfZ);
    for (let i = 0; i < 2; i++) {
      const frozen = landing.clone();
      contacts.frozen(e, poses.clip, 0, frozen);
      expect(frozen.elements).toEqual(active.elements);
    }
    expect(warn).toHaveBeenCalledTimes(1);
    expect(e).toEqual(source);
    // A knee-high obstruction must let a shoulder pass overhead.
    rail.y = 0.025;
    rail.halfY = 0.055;
    const free = landing.clone();
    contacts.frozen(e, poses.clip, 0, free);
    expect(free.elements).toEqual(landing.elements);
  } finally {
    warn.mockRestore();
    poses.texture.dispose();
    contacts.dispose();
  }
});

test('paired melee weapons have distinct anticipation and follow-through at identical deadlines', () => {
  const poses = palette();
  const sample = (weapon: string, tick: number) => {
    const e = victim();
    e.survivor = {
      animation: 'swing',
      attack: { actionId: 'weapon.' + weapon, started: 0, activeAt: 6, endsAt: 24, combo: 0 },
    } as EntitySnapshot['survivor'];
    const offsets = new JointOffsets();
    meleePose(e, tick, undefined, offsets);
    const blend = poses.sample(e.id, 'swing', 0, 0);
    const frame = offsets.crowd(e.id, poses, 0, blend);
    return poses.part(frame, ...blend, poses.clip.parts.indexOf('armR'), new Matrix4()).elements;
  };
  for (const [a, b] of [
    ['bat', 'nail-bat'],
    ['machete', 'katana'],
    ['knife', 'police-baton'],
  ]) {
    expect(sample(a, 3)).not.toEqual(sample(b, 3));
    expect(sample(a, 6)).toEqual(sample(b, 6));
    expect(sample(a, 12)).not.toEqual(sample(b, 12));
  }
  poses.texture.dispose();
});
