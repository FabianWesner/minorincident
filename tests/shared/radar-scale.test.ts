import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, test } from 'vitest';
import { cameraFraming } from '../../src/data/cameraFraming';
import { l10Framing } from '../../src/levels/L10/cameraFraming';
import { View } from '../../src/render/View';
import { radarAxes, radarCameraFactor, radarCssDeg, radarPlacement, radarRange, radarRangeM, radarYaw } from '../../src/ui/radarScale';

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
/** Visible ground width of the follow camera (proportional: radius x tan(fov/2)). */
const groundWidth = (view: View) => view.radius * view.driveScale * Math.tan((view.simCamera.fov * Math.PI) / 360);

// PO 2026-12-16 (L10 radar screenshot): "Make sure the distance on the radar is the same on all levels." Orchestrator decision
// (option a): the radar covers the same share of the visible ground everywhere; the camera factor is its only input.
test('the radar range keeps one ratio to the visible ground width on every level, zoom and layer', () => {
  expect(radarRangeM).toBe(30);
  expect(radarPlacement(30, 0)).toEqual({ left: 94, top: 50, clamped: false });
  expect(radarPlacement(60, 0, true)).toEqual({ left: 94, top: 50, clamped: true });
  expect(radarPlacement(39, 0, false, 1.3).left, 'L10 road: 39 m sit where 30 m sit elsewhere').toBeCloseTo(94, 9);

  const ratios: Record<string, number> = {};
  const sample = (label: string, framing: View['framing'], at: { x: number; z: number }, zoom = 1) => {
    const view = new View();
    view.framing = framing;
    view.reset(at);
    view.zoom(Math.log(zoom), true);
    ratios[label] = radarRange(view.groundWidthScale) / groundWidth(view);
  };
  // L1-L9 use the standard framing; L10's road regions widen it 1.3x (PO 10-30), its finale does not.
  sample('standard zoom 1', null, { x: 0, z: 0 });
  sample('standard zoom 0.6', null, { x: 0, z: 0 }, 0.6);
  sample('standard zoom 1.5 (launcher)', null, { x: 0, z: 0 }, 1.5);
  sample('L10 road zoom 1', (x, z) => l10Framing(x, z, false), { x: 640, z: 8 });
  sample('L10 road zoom 1.5', (x, z) => l10Framing(x, z, false), { x: 640, z: 8 }, 1.5);
  sample('L10 finale', (x, z) => l10Framing(x, z, true), { x: 640, z: 8 });
  const reference = radarRangeM / (cameraFraming.radiusM * Math.tan((cameraFraming.fovDeg * Math.PI) / 360));
  for (const [label, ratio] of Object.entries(ratios)) expect(ratio, label).toBeCloseTo(reference, 9);
  const road = new View();
  road.framing = (x, z) => l10Framing(x, z, false);
  road.reset({ x: 640, z: 8 });
  expect(radarRange(road.groundWidthScale), 'L10 road range').toBeCloseTo(39, 6);

  // No level, view or HUD layer keeps a private projection: the old copies were `/ 30) * 44`, `44 / 30` and `44 / Math.max(30`.
  const offenders = [...sources('src/ui'), ...sources('src/levels'), ...sources('src/presentation')].filter(
    file =>
      !file.endsWith('radarScale.ts') &&
      /\/ 30\) \* 44|44 \/ 30|44 \/ Math\.max\(30|radarRangeM\s*=|radarEdgePct\s*=/.test(readFileSync(file, 'utf8')),
  );
  expect(offenders).toEqual([]);
});

// PO 2026-12-17 ("radar is the same everywhere"): a first-person lens (L6 platform view, L9 cab) keeps the fixed 30 m range, the
// top-down levels' default-zoom range, however the follow rig under it widens (L9 ramp jumps and drive speed measured 41-46 m).
test('first-person lenses keep the fixed 30 m radar range', () => {
  const view = new View();
  view.reset({ x: 0, z: 0 });
  view.driveScale = 1.5;
  view.zoom(Math.log(1.4), true);
  expect(radarRange(radarCameraFactor(view)), 'follow camera widens').toBeGreaterThan(40);
  view.playLens = { position: view.camera.position.clone(), target: view.camera.position.clone(), frame: () => 70 };
  expect(radarRange(radarCameraFactor(view)), 'cab / first person').toBe(30);
  view.playLens = undefined;
  expect(radarCameraFactor(view)).toBe(view.groundWidthScale);
});

describe('radar orientation (PO 12-17 L10: radar and reality out of sync)', () => {
  const followYaw = Math.PI / 4;
  it('puts what is ahead on screen at the radar top and screen-right at the radar right', () => {
    // Follow camera at azimuth pi/4: screen-up on the ground is world (-1, -1), screen-right is world (1, -1).
    const ahead = radarPlacement(-10, -10, false, 1, followYaw);
    expect(ahead.left).toBeCloseTo(50, 9);
    expect(ahead.top).toBeLessThan(50);
    const right = radarPlacement(10, -10, false, 1, followYaw);
    expect(right.top).toBeCloseTo(50, 9);
    expect(right.left).toBeGreaterThan(50);
  });
  it('keeps north-up at yaw 0 and preserves distance', () => {
    expect(radarAxes(3, 4, 0)).toEqual({ right: 3, down: 4 });
    const { right, down } = radarAxes(3, 4, 1.234);
    expect(Math.hypot(right, down)).toBeCloseTo(5, 9);
  });
  it('reads the yaw from a camera matrix (top-down, tilted and eye-level views)', () => {
    for (const yaw of [0, followYaw, -2.1, 3]) {
      for (const pitch of [-Math.PI / 2 + 1e-3, -0.9, 0]) {
        // Camera looking along ground direction (-sin yaw, -cos yaw), tilted down by -pitch; columns X, Y, Z of matrixWorld.
        const f = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
        const xAxis = [Math.cos(yaw), 0, -Math.sin(yaw)];
        const zAxis = f.map(v => -v);
        const yAxis = [
          zAxis[1] * xAxis[2] - zAxis[2] * xAxis[1],
          zAxis[2] * xAxis[0] - zAxis[0] * xAxis[2],
          zAxis[0] * xAxis[1] - zAxis[1] * xAxis[0],
        ];
        const elements = [...xAxis, 0, ...yAxis, 0, ...zAxis, 0, 0, 0, 0, 1];
        const got = radarYaw({ matrixWorld: { elements } });
        expect(Math.cos(got - yaw)).toBeCloseTo(1, 6);
      }
    }
  });
  it('turns drawn layers clockwise by the yaw', () => {
    expect(radarCssDeg(followYaw)).toBeCloseTo(45, 9);
  });
});

test('the follow camera turns the radar so a point ahead on screen sits ahead on the radar (L10 checkpoint report)', () => {
  const view = new View();
  view.reset({ x: 0, z: 0 });
  view.camera.updateMatrixWorld();
  const yaw = radarYaw(view.camera);
  const sgn = (v: number) => (Math.abs(v) < 1e-6 ? 0 : Math.sign(v));
  // A ground point that projects above screen centre must land above radar centre; one to the right, right of it.
  for (const [dx, dz] of [
    [-8, -8],
    [8, -8],
    [0, -12],
    [12, 0],
  ]) {
    const p = view.camera.position.clone().set(dx, 0, dz).project(view.camera),
      c = view.camera.position.clone().set(0, 0, 0).project(view.camera),
      radar = radarPlacement(dx, dz, false, 1, yaw);
    expect(sgn(radar.left - 50), `screen-x of (${dx}, ${dz})`).toBe(sgn(p.x - c.x));
    expect(sgn(50 - radar.top), `screen-y of (${dx}, ${dz})`).toBe(sgn(p.y - c.y));
  }
});
