import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { cameraFraming } from '../../src/data/cameraFraming';
import { l10Framing } from '../../src/levels/L10/cameraFraming';
import { View } from '../../src/render/View';
import { radarCameraFactor, radarPlacement, radarRange, radarRangeM } from '../../src/ui/radarScale';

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
