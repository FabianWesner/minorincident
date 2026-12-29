import { FacadeDamage } from '../destruction/FacadeDamage';
import type { SimWorld } from '../root/SimWorld';
import type { Vec2 } from '../../core/maths';
type Point = Vec2 & { y: number };
export interface SceneryRay {
  action: string;
  origin: Point;
  direction: Point;
  range: number;
  blast: number;
}

/** Synchronous breakage and a lossy one-way feed for purely cosmetic hits. */
export class SceneryHits {
  readonly damage?: FacadeDamage;
  constructor(world?: SimWorld) {
    if (world) this.damage = new FacadeDamage(world);
  }
  readonly pending: SceneryRay[] = [];
  ray(action: string, origin: Point, direction: Vec2 & { y?: number }, range: number, blast = 0, energy = 0): void {
    if (this.pending.length >= 96) this.pending.shift();
    const ray = {
      action,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y ?? 0, z: direction.z },
      range,
      blast,
    };
    this.damage?.strike(ray, energy);
    this.pending.push(ray);
  }
  explosion(action: string, at: Vec2, height: number, radius: number, energy = 0): void {
    this.ray(action, { x: at.x, y: height, z: at.z }, { x: 0, z: 0 }, 0, radius, energy);
  }
}
