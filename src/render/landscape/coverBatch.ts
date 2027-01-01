import type { BufferGeometry, InstancedMesh, Matrix4, Sphere } from 'three/webgpu';

/** Mark in `worn` of a plant that is no longer there at all. */
export const gone = 255;
export interface GroundCoverBatch {
  geometry: BufferGeometry;
  mesh: InstancedMesh;
  placements: Matrix4[];
  bounds: Sphere[];
  visibleIndices: Int32Array;
  slots: Int32Array;
  kind: string;
  worn: Uint8Array;
  original?: Float32Array;
  cells?: Map<number, number[]>;
  wornCount?: number;
  tall: boolean;
}
