import { expect, test } from 'vitest';
import { Box3, BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Object3D } from 'three/webgpu';
import { crownBite, crownFlat, crownGeometry, flattenCrown } from '../../../src/render/Foliage';
import { WearView } from '../../../src/render/landscape/WearView';
import { worldAssets } from '../../../src/content/assets/worldDefinitions';
import { split } from '../../../src/render/DestructionView';
import {
  breakBed,
  fenceBlast,
  fenceBlow,
  fenceCar,
  fencePostKeep,
  fenceRailTop,
  flattenHedge,
  formFor,
  formSpec,
  hedgeBlow,
  newPiece,
  wearKind,
  wearLimit,
  type WearDims,
} from '../../../src/render/landscape/wearRules';

const dims = (asset: string): WearDims => worldAssets[asset].dimensions;

test('landscape wear families come from asset traits', () => {
  expect(wearKind('prop.hedge')).toBe('hedge');
  expect(wearKind('prop.garden-bush')).toBe('hedge');
  expect(wearKind('prop.garden-bush-small')).toBe('hedge');
  expect(wearKind('prop.picket-fence')).toBe('fence');
  expect(wearKind('prop.privacy-fence')).toBe('fence');
  expect(wearKind('prop.flower-bed.large')).toBe('bed');
  expect(wearKind('prop.flower-box')).toBe('bed');
  expect(wearKind('prop.bench')).toBeUndefined();
  expect(wearKind('bld.house-a')).toBeUndefined();
  expect(wearKind('weapon.fire-axe')).toBeUndefined();
});

test('a hedge takes bites, flattens after repeated cuts and switches worn form', () => {
  const d = dims('prop.hedge');
  const piece = newPiece('h', 'hedge', 'prop.hedge');
  expect(formFor(piece)).toBe('hedge|bite');
  expect(hedgeBlow(piece, [0, 0.8, 0], true, d)).toBe(true);
  expect(piece.flattened).toBe(false);
  expect(hedgeBlow(piece, [0.4, 0.7, 0], true, d)).toBe(true);
  expect(piece.flattened).toBe(true);
  expect(formFor(piece)).toBe('hedge|flat');
  const cuts = piece.cuts.length;
  expect(hedgeBlow(piece, [-0.4, 0.7, 0], true, d)).toBe(false);
  const same = newPiece('r', 'hedge', 'prop.hedge');
  expect(hedgeBlow(same, [0, 0.8, 0], true, d)).toBe(true);
  expect(hedgeBlow(same, [0, 0.8, 0], true, d)).toBe(true);
  expect(same.flattened).toBe(true);
  expect(hedgeBlow(same, [0, 0.8, 0], true, d)).toBe(false);
  expect(piece.cuts).toHaveLength(cuts);
  expect(flattenHedge(piece, d)).toBe(false);
  const small = newPiece('s', 'hedge', 'prop.garden-bush-small');
  expect(flattenHedge(small, dims('prop.garden-bush-small'), 0.3)).toBe(true);
  expect(small.cuts.length).toBeLessThanOrEqual(wearLimit.cuts);
  expect(formFor(small)).toBe('hedge|flat');
});

test('fence hits keep posts and the lower rail, and choose gap forms by cut count', () => {
  const d = dims('prop.picket-fence'),
    a = newPiece('p', 'fence', 'prop.picket-fence');
  expect(formFor(a)).toBe('fence|gap1');
  expect(fenceBlow(a, [0, 0.8, 0.9], d)).toBe(true);
  expect(formFor(a)).toBe('fence|gap1');
  const cut = a.cuts[0];
  expect(cut.min[1]).toBeGreaterThanOrEqual(fenceRailTop(d) - 0.001);
  expect(Math.abs(cut.min[2])).toBeLessThanOrEqual(d.z / 2 - fencePostKeep(d) + 0.001);
  expect(fenceBlast(a, [0, 0.8, -0.6], d, false)).toBe(true);
  expect(a.cuts.length).toBeGreaterThanOrEqual(2);
  expect(formFor(a)).toBe('fence|gap2');
  const b = newPiece('q', 'fence', 'prop.privacy-fence');
  expect(fenceCar(b, [0, 0.8, 0], dims('prop.privacy-fence'))).toBe(true);
  for (let i = 0; i < 30; i++) fenceBlow(b, [0, 0.8, i * 0.1 - 1.5], dims('prop.privacy-fence'));
  expect(b.cuts.length).toBeLessThanOrEqual(wearLimit.cuts);
});

test('a flower bed breaks once and switches to its broken form', () => {
  const d = dims('prop.flower-bed.large');
  const bed = newPiece('bed', 'bed', 'prop.flower-bed.large');
  expect(breakBed(bed, [0.2, 0.5, 0.3], d)).toBe(true);
  expect(formFor(bed)).toBe('bed|broken');
  expect(breakBed(bed, undefined, d)).toBe(false);
  expect(bed.cuts).toHaveLength(2);
});

test('every ready form comes from the intact envelope; only flattened hedges widen, by at most 15 %', () => {
  const assets = [
    'prop.hedge',
    'prop.garden-bush',
    'prop.garden-bush-small',
    'prop.picket-fence',
    'prop.privacy-fence',
    'prop.flower-bed.large',
  ];
  for (const asset of assets) {
    const d = dims(asset),
      kind = wearKind(asset)!;
    const forms =
      kind === 'hedge'
        ? ['hedge|bite', 'hedge|flat']
        : kind === 'fence'
          ? ['fence|gap1', 'fence|gap2']
          : ['bed|broken'];
    for (const form of forms) {
      const spec = formSpec(form, d);
      // A synthetic intact mesh with the asset's footprint, cut exactly like the real form.
      const whole = new BoxGeometry(d.x, d.y, d.z).translate(0, d.y / 2, 0);
      const { geometry } = split(whole, spec.cuts.map(bounds => ({ bounds })), true);
      geometry.scale(spec.scale[0], spec.scale[1], spec.scale[2]);
      geometry.computeBoundingBox();
      const b = geometry.boundingBox!,
        flat = form === 'hedge|flat',
        slack = flat ? 1.15 : 1.0001;
      expect(b.min.x, `${asset} ${form} minX`).toBeGreaterThanOrEqual((-d.x / 2) * slack - 1e-4);
      expect(b.max.x, `${asset} ${form} maxX`).toBeLessThanOrEqual((d.x / 2) * slack + 1e-4);
      expect(b.min.z, `${asset} ${form} minZ`).toBeGreaterThanOrEqual((-d.z / 2) * slack - 1e-4);
      expect(b.max.z, `${asset} ${form} maxZ`).toBeLessThanOrEqual((d.z / 2) * slack + 1e-4);
      expect(b.min.y, `${asset} ${form} minY`).toBeGreaterThanOrEqual(-1e-4);
      expect(b.max.y, `${asset} ${form} maxY`).toBeLessThanOrEqual(d.y + 1e-4);
      if (kind === 'hedge') {
        expect(spec.scale[0]).toBeLessThanOrEqual(1.15);
        expect(form === 'hedge|flat' ? b.max.y < d.y * 0.6 : b.max.y <= d.y + 1e-4).toBe(true);
      }
      whole.dispose();
      geometry.dispose();
    }
  }
});

test('worn leaf crowns stay subsets of the whole crown; the flat mat widens at most 15 %', () => {
  const whole = crownGeometry();
  whole.computeBoundingBox();
  const
    bite = crownBite(whole),
    wb = whole.boundingBox!,
    bb = bite.geometry.boundingBox!;
  expect(bite.highKept).toBeGreaterThan(30);
  expect(bite.highKept).toBeLessThan(80);
  expect(bite.lowKept).toBeGreaterThan(10);
  expect(bb.min.x).toBeGreaterThanOrEqual(wb.min.x - 1e-4);
  expect(bb.max.x).toBeLessThanOrEqual(wb.max.x + 1e-4);
  expect(bb.min.y).toBeGreaterThanOrEqual(wb.min.y - 1e-4);
  expect(bb.max.y).toBeLessThanOrEqual(wb.max.y + 1e-4);
  expect(bb.min.z).toBeGreaterThanOrEqual(wb.min.z - 1e-4);
  expect(bb.max.z).toBeLessThanOrEqual(wb.max.z + 1e-4);
  expect(crownFlat[0]).toBeLessThanOrEqual(1.15);
  expect(crownFlat[1]).toBeLessThan(1);
  const flat = new Box3().copy(wb).applyMatrix4(new Matrix4().makeScale(crownFlat[0], crownFlat[1], crownFlat[2]));
  expect(flat.max.x).toBeLessThanOrEqual(wb.max.x * 1.15 + 1e-4);
  expect(flat.max.y).toBeLessThan(wb.max.y);
});

test('a flattened crown lies where the hedge stood, however far from the middle of the map', () => {
  const crown = new Matrix4().makeScale(0.8, 1.1, 0.8).setPosition(-48, 1.1, -25),
    flat = flattenCrown(crown, new Matrix4()).elements;
  expect([flat[12], flat[14]]).toEqual([-48, -25]);
  expect(flat[13]).toBeCloseTo(1.1 * crownFlat[1]);
  expect(flat[0]).toBeCloseTo(0.8 * crownFlat[0]);
  expect(flat[5]).toBeCloseTo(1.1 * crownFlat[1]);
});

function wearScene(asset: string, count: number, band: 'lod0' | 'lod1' | 'lod2' = 'lod2') {
  const d = dims(asset),
    model = new Group(),
    geometry = new BoxGeometry(d.x, d.y, d.z).translate(0, d.y / 2, 0),
    material = new MeshBasicNodeMaterial();
  model.add(new Mesh(geometry, material));
  const refs = Array.from({ length: count }, (_, i) => {
    const ref = new Object3D();
    ref.position.set((i % 8) * 3, 0, Math.floor(i / 8) * 4);
    ref.userData.placementId = `p${i}`;
    return ref;
  });
  const source = { sourceModel: model };
  const entry = {
    id: asset,
    refs,
    origin: [0, 0],
    bands: refs.map(() => band),
    hero: source,
    near: source,
    far: source,
    loaded: true,
    nearLoaded: true,
  };
  const worn: [string, string | null][] = [];
  const district = {
    lodBatches: [entry],
    dirtyEntries: new Set(),
    foliage: {
      prepareWorn() {},
      setWorn(id: string, form: string | null) {
        worn.push([id, form]);
      },
      resetWear() {},
      clearWorn() {},
      planterHit() {
        return undefined;
      },
      wear() {
        return 0;
      },
    },
    groundAt: () => 0,
    world: { groundHeight: () => 0 },
  };
  const wear = new WearView(district as never);
  const rays = refs.map(ref => ({
    action: 'weapon.fire-axe',
    origin: { x: ref.position.x, y: 1, z: ref.position.z },
    direction: { x: 0, y: -1, z: 0 },
    range: 1,
    blast: 0,
  }));
  const world = {
    tick: 1,
    entities: { restoreEpoch: 0, get: (id: number) => (id === 1 ? { transform: { x: 10.5, y: 0, z: 6 } } : undefined) },
    spatial: { query() {} },
    systems: { combat: { scenery: { pending: rays } } },
  };
  const dispose = () => {
    wear.dispose();
    geometry.dispose();
    material.dispose();
  };
  return { wear, refs, entry, worn, world, dispose };
}

test('damaged pieces keep their place in a form when prewarmed before binding', () => {
  const { wear, refs, world, dispose } = wearScene('prop.privacy-fence', 40);
  try {
    wear.prewarmLoad();
    wear.update(world as never);
    let drawn = 0;
    const pose = new Matrix4();
    for (const child of wear.children) {
      if (!(child instanceof InstancedMesh) || !child.name.startsWith('wear:') || !child.count) continue;
      child.getMatrixAt(0, pose);
      if (pose.getMaxScaleOnAxis() > 0) drawn += child.count;
    }
    expect(drawn).toBe(40);
    expect(refs.every(ref => ref.userData.destructed === true)).toBe(true);
  } finally {
    dispose();
  }
});

test('a damaged form follows its target between detail bands', () => {
  const { wear, entry, world, dispose } = wearScene('prop.privacy-fence', 1, 'lod1');
  try {
    wear.prewarmLoad();
    wear.update(world as never);
    (world.systems.combat.scenery.pending as unknown[]).length = 0;
    const live = () => {
      const pose = new Matrix4(),
        names: string[] = [];
      for (const child of wear.children) {
        if (!(child instanceof InstancedMesh) || !child.name.startsWith('wear:') || !child.count) continue;
        child.getMatrixAt(0, pose);
        if (pose.getMaxScaleOnAxis() > 0) names.push(child.name);
      }
      return names;
    };
    expect(live().some(name => name.includes('|lod1:'))).toBe(true);
    entry.bands[0] = 'lod2';
    world.tick = 2;
    wear.update(world as never);
    expect(live().some(name => name.includes('|lod2:'))).toBe(true);
    expect(live().some(name => name.includes('|lod1:'))).toBe(false);
    entry.bands[0] = 'lod1';
    world.tick = 3;
    wear.update(world as never);
    expect(live().some(name => name.includes('|lod1:'))).toBe(true);
  } finally {
    dispose();
  }
});

test('a damaged piece shows its whole model again when its worn form cannot be built', () => {
  const { wear, refs, entry, world, dispose } = wearScene('prop.privacy-fence', 1, 'lod2');
  try {
    entry.near = { sourceModel: new Group() };
    wear.prewarmLoad();
    wear.update(world as never);
    (world.systems.combat.scenery.pending as unknown[]).length = 0;
    expect(refs[0].userData.destructed).toBe(true);
    entry.bands[0] = 'lod1';
    world.tick = 2;
    wear.update(world as never);
    expect(refs[0].userData.destructed).toBe(false);
  } finally {
    dispose();
  }
});

test('a damaged piece takes its closer form once the closer model has loaded', () => {
  const { wear, entry, world, dispose } = wearScene('prop.privacy-fence', 1, 'lod1');
  const live = () => wear.children.filter(c => c instanceof InstancedMesh && c.name.startsWith('wear:') && c.count > 0 && scaleOf(c) > 0).map(c => c.name);
  const scaleOf = (mesh: InstancedMesh) => {
    const pose = new Matrix4();
    mesh.getMatrixAt(0, pose);
    return pose.getMaxScaleOnAxis();
  };
  try {
    entry.nearLoaded = false;
    wear.prewarmLoad();
    wear.update(world as never);
    (world.systems.combat.scenery.pending as unknown[]).length = 0;
    expect(live().every(name => name.includes('|lod2:')) && live().length).toBe(1);
    entry.nearLoaded = true;
    world.tick = 2;
    wear.update(world as never);
    expect(live().every(name => name.includes('|lod1:')) && live().length).toBe(1);
  } finally {
    dispose();
  }
});

test('a mark counts as gone only where the boards have broken off', () => {
  const { wear, refs, world, dispose } = wearScene('prop.privacy-fence', 1);
  try {
    wear.prewarmLoad();
    const at = (y: number, z: number) => ({ x: refs[0].position.x, y, z: refs[0].position.z + z });
    expect(wear.gone(at(1, 0))).toBe(false);
    const version = wear.version;
    wear.update(world as never);
    expect(wear.version).toBeGreaterThan(version);
    expect(wear.gone(at(1, 0))).toBe(true);
    expect(wear.gone(at(0.2, 0))).toBe(false);
    expect(wear.gone(at(1, dims('prop.privacy-fence').z / 2 - 0.05))).toBe(false);
    expect(wear.gone({ ...at(1, 0), x: 3 })).toBe(false);
  } finally {
    dispose();
  }
});

test.each(['lod0', 'lod2'] as const)('a blast between pictures of one tick strips the bush at %s', band => {
  const { wear, refs, worn, world, dispose } = wearScene('prop.garden-bush-small', 1, band);
  try {
    const queue = world.systems.combat.scenery.pending;
    const ray = queue.pop()!;
    wear.prewarmLoad();
    wear.update(world as never);
    expect(worn).toHaveLength(0);
    queue.push({ ...ray, action: 'explosion.grenade', range: 0, blast: 2.6 });
    wear.update(world as never);
    expect(refs[0].userData.destructed).toBe(true);
    expect(worn.at(-1)?.[1]).toBe('hedge|bare');
  } finally {
    dispose();
  }
});
