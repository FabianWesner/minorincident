import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { LensVeil } from '../../../tools/filmmotion/crowd/street/lensVeil';

const her = { x: 0, y: 0.75, z: 0, height: 1.5 };
function behind() {
  const camera = new PerspectiveCamera(55, 16 / 9, 0.1, 100);
  camera.position.set(0, 1.7, 2.6);
  camera.lookAt(0, 1.1, 0);
  camera.updateMatrixWorld();
  return camera;
}
const at = (x: number, z: number, threat = false, id = 7) => ({ id, x, y: 0.8, z, height: 1.6, threat });
/** Somebody walks along a way, sixty pictures a second; what is drawn of him in each. */
function walk(way: (t: number) => [number, number], seconds: number, threat: (t: number) => boolean = () => false) {
  const veil = new LensVeil(), camera = behind(), shown: number[] = [];
  for (let n = 0; n <= seconds * 60; n++) {
    veil.begin(camera, n / 60, her);
    shown.push(veil.of(at(...way(n / 60), threat(n / 60))));
  }
  return shown;
}

test('whoever steps between the lens and her fades out, softly, and comes back the same way', () => {
  const shown = walk(t => [-3 + t, 1.3], 6);
  expect(shown[0]).toBe(1);
  expect(Math.min(...shown)).toBe(0);
  expect(shown.at(-1)).toBe(1);
  for (let n = 1; n < shown.length; n++) expect(Math.abs(shown[n] - shown[n - 1])).toBeLessThan(0.1);
  // Once away and once back: no flicker.
  const turns = shown.slice(1).map((v, n) => Math.sign(v - shown[n])).filter(Boolean);
  expect(turns.filter((v, n) => n && v !== turns[n - 1]).length).toBe(1);
});
test('a step to and fro at the edge does not make him flicker', () => {
  for (let edge = -1.6; edge < 0; edge += 0.05) {
    const shown = walk(t => [edge + 0.03 * Math.sin(t * 9), 1.3], 4).slice(60);
    expect(Math.max(...shown) - Math.min(...shown), `at ${edge}`).toBeLessThan(0.01);
  }
});
test('beside her, behind her and far ahead everybody stays', () => {
  for (const [x, z] of [[-0.7, 0], [0.7, -0.1], [0, -1], [1.5, -4], [0, 4]] as const) expect(Math.min(...walk(() => [x, z], 1))).toBe(1);
});
test('a head at the lens goes although it stands beside her in the picture', () => {
  expect(walk(() => [-0.55, 1.9], 1).at(-1)).toBe(0);
});
test('an infected who is about to hit her is there again at once', () => {
  const shown = walk(() => [0, 0.9], 2, t => t > 1);
  expect(shown[59]).toBe(0);
  expect(shown[60 + 8]).toBeGreaterThanOrEqual(0.55);
  expect(shown.at(-1)).toBeGreaterThanOrEqual(0.55);
});
test('right beside her and a little before her he is half seen through, also while he strikes, and whole again beside her', () => {
  for (const threat of [false, true]) {
    expect(walk(() => [0.4, 0.25], 1, () => threat).at(-1)).toBeCloseTo(0.56, 2);
    expect(walk(() => [0.75, 0], 1, () => threat).at(-1)).toBe(1);
  }
  const shown = walk(t => [0.75 - 0.35 * Math.sin(t), 0.25 * Math.sin(t)], Math.PI);
  expect(Math.min(...shown)).toBeCloseTo(0.56, 2);
  expect(shown.at(-1)).toBe(1);
});
test('in the other views and in films nobody goes', () => {
  const veil = new LensVeil();
  veil.begin(behind(), 1, undefined);
  expect(veil.of(at(0, 1.3))).toBe(1);
});
test('a brute goes sooner than somebody slim on the same spot, and an attacker right at the lens leaves the sight of her', () => {
  const shown = (chest: number, threat: boolean, x: number, z: number) => { const veil = new LensVeil(); veil.begin(behind(), 0, her); return veil.of({ ...at(x, z, threat), chest }); };
  expect(shown(0.1, false, -1, 0.9)).toBe(1);
  expect(shown(0.45, false, -1, 0.9)).toBe(0);
  const near = shown(0.45, true, 0, 2);
  expect(near).toBeGreaterThan(0.3);
  expect(near).toBeLessThan(0.5);
});
test('somebody who bends down goes as soon as his head comes before her', () => {
  const shown = (neck?: Vector3) => { const veil = new LensVeil(); veil.begin(behind(), 0, her); return veil.of({ ...at(-1, 1.2), neck }); };
  expect(shown()).toBe(1);
  expect(shown(new Vector3(-0.35, 0.95, 1.7))).toBe(0);
});
