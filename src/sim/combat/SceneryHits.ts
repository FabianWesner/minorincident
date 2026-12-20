import type { Vec2 } from '../../core/maths';
type Point = Vec2 & { y: number };
export interface SceneryRay {
  action: string;
  origin: Point;
  direction: Point;
  range: number;
  blast: number;
}

/** One-way cosmetic feed. A paused or headless renderer never back-pressures combat. */
export class SceneryHits {
  readonly pending: SceneryRay[] = [];
  ray(action: string, origin: Point, direction: Vec2 & { y?: number }, range: number, blast = 0): void {
    if (this.pending.length >= 96) this.pending.shift();
    this.pending.push({
      action,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y ?? 0, z: direction.z },
      range,
      blast,
    });
  }
  explosion(action: string, at: Vec2, height: number, radius: number): void {
    this.ray(action, { x: at.x, y: height, z: at.z }, { x: 0, z: 0 }, 0, radius);
  }
}
