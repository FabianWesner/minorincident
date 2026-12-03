/** Defines the map canvas port used by level-owned diagnostic overlays. */
export type Xz = { x: number; z: number };
export interface Canvas {
  set(x: number, y: number, color: number[]): void;
  toPx(x: number, z: number): [number, number];
  line(a: Xz, b: Xz, color: number[], width?: number): void;
}
