import { Box3, Matrix4, Object3D, PerspectiveCamera, type Raycaster, Vector3 } from 'three/webgpu';
import { drawnBetween } from '../../../src/render/district/drawnBetween';
import { afterEach, expect, test } from 'vitest';
import { RevealSubject } from '../../../src/render/game/RevealSubject';
import { DistrictOcclusion } from '../../../src/render/district/DistrictOcclusion';
import { lanternCover } from '../../../src/render/district/lampOcclusion';
import { SubjectOcclusion } from '../../../src/render/SubjectOcclusion';
import { streetPropRange } from '../../../src/render/lodPolicy';
import { cutMode } from '../../../src/render/InstancedGroup';
import { revealFront } from '../../../src/render/SeeThrough';

type Args = ConstructorParameters<typeof DistrictOcclusion>;
type UpdateView = Parameters<DistrictOcclusion['update']>[0];
const her = { x: 0, y: 0.7, z: 0, yaw: 0 };
const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 200);
afterEach(() => revealFront(camera));

/** Her subject with living infected at the given places. */
function subjectOf(infected: readonly [number, number][], fromBehind: boolean) {
  const reveal = new RevealSubject();
  const bodies = infected.map(([x, z]) => ({ transform: { ...her, x, z }, health: { current: 50 }, infected: {} }));
  const world = {
    tick: 0,
    entities: { get: (id: number) => bodies[id - 2], iterate: () => [] },
    spatial: { query: () => bodies.map((_, i) => i + 2) },
  };
  reveal.update(world as unknown as Parameters<RevealSubject['update']>[0], {
    current: her,
    bicycle: null,
    vehicles: null,
    entityAssets: null,
    objective: { x: 0, z: -20 },
    seated: false,
    infectedRadius: 30,
    fromBehind,
  });
  return reveal;
}

/** What opens of the given things (half extents 2.5 × 0.2 across her way unless said otherwise). */
function opened(
  view: Partial<UpdateView>,
  things: Record<string, { x: number; z: number; hx?: number; hz?: number }>,
  reveal: RevealSubject,
  { id = 'prop.privacy-fence', height = 2, drawn = true, wholeVehicles = false, courier = undefined as typeof her | undefined } = {},
): string[] {
  const batch = { seeThrough: (enabled: boolean, ref: Object3D) => void (ref.userData.occluder = enabled), occludesReference: () => drawn };
  const refs = Object.entries(things).map(([name, { x, z }]) => {
    const ref = new Object3D();
    ref.name = name;
    ref.position.set(x, 0, z);
    return ref;
  });
  const lodBatches = Object.values(things).map(({ hx = 2.5, hz = 0.2 }, i) => ({
    id,
    refs: [refs[i]],
    origin: [0, 0],
    height,
    foot: { cx: 0, cz: 0, hx, hz },
    hero: batch,
    near: batch,
    far: batch,
  }));
  const policy = new DistrictOcclusion(
    { lodBatches, dressingEntries: [] } as unknown as Args[0],
    {} as Args[1],
    () => {},
    () => {},
  );
  policy.wholeVehicles = wholeVehicles;
  policy.update({ camera, ...view } as UpdateView, true, her, reveal.subject, false, courier, 0, reveal.members);
  return [...policy.cutPlacements].map(ref => ref.name);
}

function lookFromBehind() {
  camera.position.set(0.5, 2.1, 3);
  camera.lookAt(0.5, 1.2, -6);
  camera.updateMatrixWorld();
  revealFront(camera, her, undefined, true);
}

// Visual QA 2026-12-31: a fence, a parked car and a lorry faded away while she rode towards them.
test('from behind her nothing ahead opens, whoever stands beyond it, and what is between lens and her does', () => {
  lookFromBehind();
  const view = { heroLevel: true, streetLevel: true, behind: {} } as Partial<UpdateView>;
  const things = { fenceAhead: { x: 0, z: -0.7 }, carAhead: { x: 3, z: -8, hx: 1, hz: 2.3 }, hedgeBetween: { x: 0, z: 1.5 } };
  const crowd = subjectOf(
    [
      [1, -12],
      [6, -14],
      [-3, -10],
    ],
    true,
  );
  expect(crowd.members).toHaveLength(1);
  expect(crowd.subject.min.z).toBeCloseTo(-0.55);
  expect(opened(view, things, crowd)).toEqual(['hedgeBetween']);
  // Even a subject that reaches far ahead opens nothing there.
  expect(
    opened(
      view,
      things,
      subjectOf(
        [
          [1, -12],
          [6, -14],
        ],
        false,
      ),
    ),
  ).toEqual(['hedgeBetween']);
});

test('from behind her a vehicle ahead keeps its hull, one between lens and her opens', () => {
  lookFromBehind();
  const hull = new Box3(new Vector3(-4, 0, -1.2), new Vector3(4, 3, 1.2));
  const occlusion = new SubjectOcclusion();
  const reaching = new Box3(new Vector3(-6, 0, -20), new Vector3(6, 2, 1));
  occlusion.setSubject(camera.position, reaching, true);
  expect(occlusion.blockedBy(hull, new Matrix4().makeTranslation(0, 0, -8))).toBe(false);
  expect(occlusion.blockedBy(new Box3(new Vector3(-4, 0, -0.3), new Vector3(4, 3, 0.3)), new Matrix4().makeTranslation(0, 0, 1.7))).toBe(
    true,
  );
  // The view from above opens whatever hides one of the group, as before.
  occlusion.setSubject(camera.position, reaching);
  expect(occlusion.blockedBy(hull, new Matrix4().makeTranslation(0, 0, -8))).toBe(true);
});

test('from above, the fence before her stays open when a crawler comes near, and a corner of the group nobody is in opens nothing', () => {
  camera.position.set(12, 14, 12);
  camera.lookAt(0, 0.9, 0);
  camera.updateMatrixWorld();
  revealFront(camera, her);
  const things = { before: { x: 1, z: 1, hx: 0.3, hz: 0.3 }, empty: { x: 6.6, z: 1.2, hx: 0.15, hz: 0.15 } };
  const alone = opened({}, things, subjectOf([], false));
  const withCrawler = opened(
    {},
    things,
    subjectOf(
      [
        [6, -5],
        [-5, 6],
      ],
      false,
    ),
  );
  expect(alone).toContain('before');
  expect(withCrawler).toEqual(alone);
});

// PO tester 2026-12-31: a wreck she ran past fell into slices although nothing of it stood before her.
test('from behind her a thing whose box the lens has entered opens only when something of it is drawn between the two', () => {
  lookFromBehind();
  const view = { heroLevel: true, streetLevel: true, behind: {} } as Partial<UpdateView>,
    beside = { wreck: { x: 1.5, z: 1.5, hx: 1.6, hz: 2 } },
    alone = subjectOf([], true);
  expect(opened(view, beside, alone, { courier: her })).toEqual(['wreck']);
  expect(opened(view, beside, alone, { courier: her, drawn: false })).toEqual([]);
});

test('where vehicles go as a whole, one she is seen over stays and one that hides her goes', () => {
  camera.position.set(12, 14, 12);
  camera.lookAt(0, 0.9, 0);
  camera.updateMatrixWorld();
  revealFront(camera, her);
  const car = { car: { x: 1.6, z: 1.6, hx: 0.8, hz: 0.8 } },
    go = (height: number) => opened({}, car, subjectOf([], false), { id: 'veh.sedan-white', height, wholeVehicles: true, courier: her });
  expect(go(1.2)).toEqual([]);
  expect(go(3.4)).toEqual(['car']);
});

test('one that goes in one piece has its own range of modes, and is whole when nothing hides her', () => {
  const thing = (userData: object) => cutMode(Object.assign(new Object3D(), { userData }));
  expect(thing({ onePiece: true })).toBe(6);
  expect(thing({ occluder: true, wholeOccluder: true, onePiece: true, wholeFade: 0.25 })).toBe(5.75);
  expect(thing({ occluder: true, wholeOccluder: true, onePiece: true, wholeFade: 1 })).toBe(5);
  expect(thing({ occluder: true, wholeOccluder: true, wholeFade: 1 })).toBe(3);
  expect(thing({ occluder: true })).toBe(1);
  expect(thing({})).toBe(0);
});

test('a lamp beside or behind her does not fade, one before her does', () => {
  const eye = { x: 12, y: 14, z: 12 },
    feet = { x: 0, y: 0, z: 0 };
  expect(lanternCover(eye, feet, 1, 1)).toBeGreaterThan(0.9);
  expect(lanternCover(eye, feet, 2.5, -0.5)).toBe(0);
  expect(lanternCover(eye, feet, -1, -1)).toBe(0);
  // Beside her on the pavement, clear of her shoulder: it stays, instead of going as soon as she comes near.
  expect(lanternCover(eye, feet, 1.4, 0.4)).toBeLessThan(0.2);
  expect(lanternCover(eye, feet, 1.5, 0.3)).toBeLessThan(0.1);
});

test('ends no prop at eye level while it is still large in the picture', () => {
  // 270 pixels are half of a 540 line picture; its field of view from behind is 50 degrees.
  const pixels = (radius: number, look: boolean) => ((2 * radius) / streetPropRange(radius, look)) * (270 / Math.tan((25 * Math.PI) / 180));
  for (const radius of [1.2, 1.6, 2.5, 4]) for (const look of [true, false]) expect(pixels(radius, look)).toBeLessThan(40);
  // Small dressing still ends early.
  expect(streetPropRange(0.3, true)).toBeLessThan(20);
});

test('a narrow upright between the lens and either shoulder opens, one outside her body stays', () => {
  const lens = new Vector3(0, 1.7, 3);
  const post = (x: number) => {
    const batch = {
      occludesReference: (probe: Raycaster) => {
        const d = -1.5 / probe.ray.direction.z;
        return d <= probe.far && Math.abs(probe.ray.direction.x * d - x) < 0.05;
      },
    };
    return drawnBetween(lens, her, { batch } as unknown as Parameters<typeof drawnBetween>[2], new Object3D());
  };
  expect(post(0.13)).toBe(true);
  expect(post(-0.13)).toBe(true);
  expect(post(0.5)).toBe(false);
});
