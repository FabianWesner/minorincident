import { dLog } from '../../core/deterministicMath';
import type { LevelSceneSpec } from '../../sim/level/labFixture';

/** Declared Scene Lab camera seam: finale timing and Mega framing use the production follow rig. */
export function applyFixtureCamera(
  spec: LevelSceneSpec | null,
  camera: { mode: string; target?: unknown; zoom?: number },
  rig: { follow(): void; zoom(delta: number, immediate: boolean): void; getState(): { targetZoom: number; spot: unknown } },
): boolean {
  if (camera.mode !== 'game' || camera.target !== 'courier') return false;
  if (spec?.cureProgression?.epilogueElapsed !== undefined) {
    rig.follow();
    rig.zoom(dLog((camera.zoom ?? 1) / rig.getState().targetZoom), true);
    return true;
  }
  if (!spec?.megaAlpha) return false;
  if (rig.getState().spot !== null) rig.follow();
  const zoom = camera.zoom ?? 1, current = rig.getState().targetZoom;
  if (Math.abs(current - zoom) > 1e-6) rig.zoom(dLog(zoom / current), true);
  return true;
}

