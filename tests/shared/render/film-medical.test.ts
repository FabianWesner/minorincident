import { Texture, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { medicalPaint } from '../../../src/render/assets/medicalPaint';
import { medicalLabel, tealCloth } from '../../../src/render/assets/medicalLabel';
import { wardEnds } from '../../../src/render/district/wardEnds';
import { paletteTokens } from '../../../src/data/palette';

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

it('covers the stretcher mark in the middle of a baked mesh', () => {
  const geo = new BufferGeometry();
  const white = paletteTokens.indexOf('picketWhite');
  geo.setAttribute('_palette', new Float32BufferAttribute([paletteTokens.indexOf('survivorRed'), white], 1));
  wardEnds(geo, true);
  expect([...geo.attributes._palette.array]).toEqual([paletteTokens.indexOf('tealDark'), white]);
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
