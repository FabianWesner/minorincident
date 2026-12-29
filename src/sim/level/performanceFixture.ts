/** Defines the render-free performance scene metadata and fixture setup port supplied by level packages. */
import type { SimWorld } from '../root/SimWorld';
import type { ScenarioDefinition } from '../district/loader';
export interface PerformanceFixture {
  id: string;
  level: string;
  spot: string;
  district?: string;
  anchor?: string;
  stress?: boolean;
  preservePose?: boolean;
  install?(world: SimWorld, arena: ScenarioDefinition, nightStreetFocus: { x: number; z: number }): void;
}
declare module './levelTools' {
  interface LevelTools {
    'performance-scenes': readonly PerformanceFixture[];
    'performance-default': PerformanceFixture;
  }
}
