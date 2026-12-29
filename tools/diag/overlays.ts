import { levelQaPackages } from '../qa/acceptance/levels/registry';
import type { LevelId } from '../../src/sim/level/level';
import type { Canvas } from './canvas';
export type { Canvas } from './canvas';
export const overlays: Partial<Record<LevelId, (canvas: Canvas) => string[]>> = Object.fromEntries(
  levelQaPackages().flatMap(qa => (qa.overlay ? [[qa.overlay.id, qa.overlay.draw]] : [])),
);
