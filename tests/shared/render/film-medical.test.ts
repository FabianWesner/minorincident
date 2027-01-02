import { Texture, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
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
  expect(original[2]).toBeCloseTo(15.3082);
  expect(shell('pal_backpackTeal')).toEqual(original);
  expect(shell('pal_picketWhite')).toEqual(['pal_picketWhite', 1, 1, 1, ...new Float32Array(3).fill(0.6)]);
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
