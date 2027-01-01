import { expect, test } from 'vitest';
import { BoxGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import type { Placement } from '../../../src/content/districts/types';
import { worldAssets } from '../../../src/content/assets/worldDefinitions';
import { breakableRole, type FacadeState, type Fracture } from '../../../src/sim/destruction/FacadeDamage';
import { ruinDetails } from '../../../src/render/district/RuinDetails';
import { HullTop } from '../../../src/render/district/hullTop';
import { DEBRIS_RECIPES, extractDebrisColors, type DebrisPalette } from '../../../src/render/district/debrisPieces';

const OLD_BRICK_AND_STONE = [0x8c4333, 0xb85f42, 0x793c37, 0x9d5337, 0xa68f7e, 0x726257, 0x54454a, 0xc19776].map(hex => {
  const c = new Color(hex);
  return [c.r, c.g, c.b] as const;
});

function hasOldBrickOrStoneColor(geometry: ReturnType<typeof ruinDetails>): boolean {
  const col = geometry.getAttribute('color');
  const norm = geometry.getAttribute('normal');
  for (let i = 0; i < col.count; i++) {
    const shade = 0.74 + norm.getY(i) * 0.26 + norm.getX(i) * 0.14;
    if (shade <= 0.05) continue;
    const r = col.getX(i) / shade;
    const g = col.getY(i) / shade;
    const b = col.getZ(i) / shade;
    for (const [br, bg, bb] of OLD_BRICK_AND_STONE) {
      if (Math.hypot(r - br, g - bg, b - bb) < 0.015) return true;
    }
  }
  return false;
}

function smallBreakables() {
  const out: { id: string; role: 'fixture' | 'wreck'; size: { x: number; y: number; z: number } }[] = [];
  for (const [id, def] of Object.entries(worldAssets)) {
    const role = breakableRole({
      assetId: id,
      id: 'test',
      position: [0, 0, 0],
      yaw: 0,
      scale: [1, 1, 1],
      visualAabb: { min: [0, 0, 0], max: [1, 1, 1] },
    } as Placement);
    if (role === 'fixture' || role === 'wreck') out.push({ id, role, size: def.dimensions });
  }
  return out;
}

test('every fixture and wreck asset in the catalogue has an explicit debris recipe', () => {
  const entries = smallBreakables();
  expect(entries.length).toBeGreaterThan(20);
  for (const entry of entries) {
    expect(DEBRIS_RECIPES[entry.id], `missing debris recipe for ${entry.id}`).toBeDefined();
  }
});

test('collapsed fixtures and wrecks stay inside footprint, on the ground, within 1500 vertices, deterministic, and never brick', () => {
  const samplePalette: DebrisPalette = {
    primary: [
      [0.12, 0.38, 0.34],
      [0.45, 0.43, 0.39],
      [0.18, 0.2, 0.28],
    ],
    glass: [0.22, 0.44, 0.48],
    earth: [0.07, 0.045, 0.025],
    foliage: [0.12, 0.28, 0.05],
    blossom: [0.68, 0.48, 0.12],
  };

  for (const { id, role, size } of smallBreakables()) {
    const state: FacadeState = { id: `inst/${id}`, role, cuts: [], blasts: 2, revision: 1, collapsed: true };
    const first = ruinDetails(state, size, undefined, { assetId: id, palette: samplePalette });
    const second = ruinDetails(state, size, undefined, { assetId: id, palette: samplePalette });

    const pos = first.getAttribute('position');
    expect(pos.count, id).toBeGreaterThan(100);
    expect(pos.count, id).toBeLessThanOrEqual(1500);
    expect(first.getAttribute('color').count, id).toBe(pos.count);
    expect(first.getAttribute('normal').count, id).toBe(pos.count);

    first.computeBoundingBox();
    const box = first.boundingBox!;
    expect(box.min.x, `${id} min.x`).toBeGreaterThanOrEqual(-size.x / 2 - 1e-4);
    expect(box.max.x, `${id} max.x`).toBeLessThanOrEqual(size.x / 2 + 1e-4);
    expect(box.min.z, `${id} min.z`).toBeGreaterThanOrEqual(-size.z / 2 - 1e-4);
    expect(box.max.z, `${id} max.z`).toBeLessThanOrEqual(size.z / 2 + 1e-4);
    expect(Math.abs(box.min.y), `${id} min.y on ground`).toBeLessThanOrEqual(0.02);

    expect(hasOldBrickOrStoneColor(first), `${id} used old brick/stone color`).toBe(false);
    expect(Array.from(pos.array), `${id} deterministic position`).toEqual(Array.from(second.getAttribute('position').array));
    expect(Array.from(first.getAttribute('color').array), `${id} deterministic color`).toEqual(
      Array.from(second.getAttribute('color').array),
    );

    first.dispose();
    second.dispose();
  }
});

test('partly shot fixtures drop small grounded scraps inside the footprint without brick colors', () => {
  const cut: Fracture = {
    kind: 'patch',
    remaining: 0,
    at: [0.1, 0.7, 0.2],
    normal: [0, 0, 1],
    bounds: { min: [-0.2, 0.4, -0.2], max: [0.4, 1.0, 0.4] },
  };
  const size = { x: 0.75, y: 1.09, z: 1.9 };
  const state: FacadeState = { id: 'bench-1', role: 'fixture', cuts: [cut], blasts: 0, revision: 1, collapsed: false };
  const geometry = ruinDetails(state, size, undefined, { assetId: 'prop.bench' });
  const pos = geometry.getAttribute('position');
  expect(pos.count).toBeGreaterThan(0);
  expect(pos.count).toBeLessThanOrEqual(1500);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  expect(box.min.x).toBeGreaterThanOrEqual(-size.x / 2 - 1e-4);
  expect(box.max.x).toBeLessThanOrEqual(size.x / 2 + 1e-4);
  expect(box.min.z).toBeGreaterThanOrEqual(-size.z / 2 - 1e-4);
  expect(box.max.z).toBeLessThanOrEqual(size.z / 2 + 1e-4);
  expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.02);
  expect(hasOldBrickOrStoneColor(geometry)).toBe(false);
  geometry.dispose();
});

test('extractDebrisColors picks area-weighted linear colors from a model and caches per object', () => {
  const group = new Group();
  const bigBox = new BoxGeometry(2, 1, 1);
  const smallBox = new BoxGeometry(0.4, 0.4, 0.4);
  const fillColor = (geom: BoxGeometry, r: number, g: number, b: number) => {
    const count = geom.getAttribute('position').count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = r;
      arr[i * 3 + 1] = g;
      arr[i * 3 + 2] = b;
    }
    geom.setAttribute('color', new Float32BufferAttribute(arr, 3));
  };
  // Big green slats + small pure-black iron frame.
  fillColor(bigBox, 0.08, 0.36, 0.1);
  fillColor(smallBox, 0, 0, 0);
  const material = new MeshBasicNodeMaterial();
  group.add(new Mesh(bigBox, material), new Mesh(smallBox, material));

  const palette = extractDebrisColors(group);
  expect(extractDebrisColors(group)).toBe(palette);
  expect(palette.primary.length).toBeGreaterThanOrEqual(2);
  // Largest surface area (green) comes first.
  expect(palette.primary[0][1]).toBeGreaterThan(palette.primary[0][0]);
  // Pure black is lifted above zero luminance.
  expect(palette.primary[1][0] + palette.primary[1][1] + palette.primary[1][2]).toBeGreaterThan(0.03);
  expect(palette.foliage).toBeDefined();

  // Unknown asset falls back to splinters in the model's own colors, never brick.
  const unknown = ruinDetails(
    { id: 'u1', role: 'fixture', cuts: [], blasts: 2, revision: 1, collapsed: true },
    { x: 1, y: 1, z: 1 },
    undefined,
    { assetId: 'prop.unknown-widget', palette },
  );
  expect(unknown.getAttribute('position').count).toBeGreaterThan(100);
  expect(hasOldBrickOrStoneColor(unknown)).toBe(false);
  unknown.dispose();
  bigBox.dispose();
  smallBox.dispose();
  material.dispose();
});

test('pieces of a solid crate lie on its flattened body, and those of a sunken lamp on the paving above its foot', () => {
  const size = { x: 1.2, y: 0.67, z: 1.05 };
  const body = new BoxGeometry(size.x, 0.3, size.z).translate(0, 0.15, 0);
  const hull = new HullTop(size);
  hull.add(body);
  expect(hull.at(0.1, 0.2)).toBeCloseTo(0.3);
  expect(hull.at(5, 0)).toBeUndefined();
  const state: FacadeState = { id: 'c', role: 'fixture', cuts: [], blasts: 1, revision: 1, collapsed: true };
  const crate = ruinDetails(state, size, undefined, { assetId: 'prop.crates', hull }).getAttribute('position');
  let above = 0;
  for (let i = 0; i < crate.count; i++) if (crate.getY(i) > 0.3) above++;
  expect(above).toBeGreaterThan(crate.count * 0.15);
  const lamp = ruinDetails(state, { x: 0.64, y: 3.9, z: 0.64 }, undefined, { assetId: 'prop.street-lamp', floor: 0.13 });
  lamp.computeBoundingBox();
  expect(lamp.boundingBox!.min.y).toBeCloseTo(0.13);
  lamp.dispose();
  body.dispose();
});
