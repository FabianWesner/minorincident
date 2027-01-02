import { Color, Texture, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { palette } from '../../../src/data/palette';
import { worldPalette } from '../../../src/data/worldLook';
import { medicalPaint } from '../../../src/render/assets/medicalPaint';
import { medicalLabel, tealCloth } from '../../../src/render/assets/medicalLabel';

it('gives the teal ring case the same world swatch and shaded colours as the original case', () => {
  function shell(name: string) {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0], 3));
    geo.setAttribute('color', new Float32BufferAttribute([1, 1, 1, 0.6, 0.6, 0.6], 3));
    const mesh = new Mesh(geo, new MeshBasicMaterial());
    mesh.material.name = name;
    medicalPaint(mesh, 'case');
    return [mesh.material.name, ...geo.attributes.color.array];
  }
  const original = shell('pal_survivorRed');
  expect(original[2]).toBeCloseTo(new Color('#00c6ba').g / new Color(palette.survivorRed).g);
  expect(shell('pal_backpackTeal')).toEqual(original);
  expect(shell('pal_picketWhite')).toEqual(['pal_picketWhite', 1, 1, 1, ...new Float32Array(3).fill(0.6)]);
});

it.each([
  ['aid', [3.7, 2.98, -3.5], [3.7, 0.854, -3.1]],
  ['aid', [3.86, 1, -3.2], [3.7, 0.7, -3.1]],
  ['camp', [1.4, 1.43, 0], [-4.6, 1, -3.4]],
  ['hospital', [4.59, 8.7, -3.05], [3.91, 8.38, 7.29]],
  ['pharmacy', [-1.15, 1.2, 0], [-1.35, 1, 0]],
  ['rescue', [-0.4, 2.3, 1.2], [0, 3, 1.2]],
  ['flight', [0, 2, 1], [1, 2, 1]],
] as const)('keeps the original %s world tint without brightening adjacent teal', (kind, badge, trim) => {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([...badge, ...trim], 3));
  geo.setAttribute('color', new Float32BufferAttribute(new Float32Array(6).fill(0.5), 3));
  const mesh = new Mesh(geo, new MeshBasicMaterial());
  mesh.material.name = 'pal_backpackTeal';
  medicalPaint(mesh, kind);
  const paint = geo.attributes.color;
  const previous = new Color(palette.tealDark).multiply(new Color(worldPalette.survivorRed));
  const shell = new Color(palette.backpackTeal);
  const red = new Color(palette.survivorRed);
  expect(paint.getX(0) * shell.r).toBeCloseTo(0.5 * previous.r / red.r, 6);
  expect(paint.getY(0) * shell.g).toBeCloseTo(0.5 * previous.g / red.g, 6);
  expect(paint.getZ(0) * shell.b).toBeCloseTo(0.5 * previous.b / red.b, 6);
  expect([...paint.array.slice(3)]).toEqual([0.5, 0.5, 0.5]);
});

it('changes both ambulance signs but leaves the lights and the stripe red', () => {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([-0.4, 2, 1.2, -0.4, 2, -1.2, -0.4, 3, 1.2, -0.4, 1, 1.2], 3));
  geo.setAttribute('color', new Float32BufferAttribute(new Float32Array(12).fill(1), 3));
  const mesh = new Mesh(geo, new MeshBasicMaterial());
  mesh.material.name = 'pal_survivorRed';
  medicalPaint(mesh, 'rescue');
  const paint = geo.attributes.color;
  for (const i of [0, 1]) expect(paint.getY(i)).toBeGreaterThan(paint.getX(i));
  for (const i of [2, 3]) expect(paint.getY(i)).toBe(1);
});

it('tints the bag cloth while retaining the white lettering and dark trim', () => {
  const data = new Uint8ClampedArray([155, 32, 30, 255, 251, 230, 224, 255, 15, 15, 16, 255]);
  tealCloth(data);
  expect([...data]).toEqual([32, 155, 140, 255, 251, 230, 224, 255, 15, 15, 16, 255]);
});

it.each([[3072, 1536, 2], [1152, 810, 4], [640, 460, 4]])('repaints both expressions and every row of the %i atlas', (width, height, count) => {
  const panel = vi.fn(() => ({ data: new Uint8ClampedArray([180, 20, 20, 93]) }));
  const save = vi.fn();
  const context = { drawImage: vi.fn(), getImageData: panel, putImageData: save };
  const map = new Texture();
  map.image = { width, height };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  try {
    medicalLabel(map, [0.748, 0.35]);
    expect(save).toHaveBeenCalledTimes(count);
    const cells = save.mock.calls.map(([patch, x, y]) => {
      expect([...patch.data]).toEqual([20, 180, 162, 93]);
      return Math.floor(2 * x / width) + 2 * Math.floor(y * count / (2 * height));
    });
    expect(new Set(cells).size).toBe(count);
  } finally {
    vi.unstubAllGlobals();
  }
});
