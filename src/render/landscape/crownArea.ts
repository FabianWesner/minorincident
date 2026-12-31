import { Matrix4, Vector3, type BufferGeometry, type InstancedMesh } from 'three/webgpu';

/** Depth-blind projected quad area, in multiples of the viewport, for the debug snapshot only. */
export function submittedCardScreenArea(
  geometry: BufferGeometry,
  batches: readonly { mesh: InstancedMesh }[],
  low: boolean,
  projection: Matrix4,
): number {
  let area = 0;
  const positions = geometry.getAttribute('position'),
    matrix = new Matrix4(),
    transform = new Matrix4(),
    point = new Vector3();
  for (const { mesh } of batches)
    for (let instance = 0; instance < mesh.count; instance++) {
      mesh.getMatrixAt(instance, matrix);
      transform.multiplyMatrices(projection, matrix);
      for (let card = 0; card < (low ? 40 : 80); card++) {
        let polygon = Array.from({ length: 4 }, (_, i) => {
          point.fromBufferAttribute(positions, card * 4 + i).applyMatrix4(transform);
          return [point.x * 0.5 + 0.5, point.y * 0.5 + 0.5];
        });
        for (const [axis, edge, above] of [
          [0, 0, true],
          [0, 1, false],
          [1, 0, true],
          [1, 1, false],
        ] as const) {
          const clipped: number[][] = [];
          for (let i = 0; i < polygon.length; i++) {
            const a = polygon[i],
              b = polygon[(i + 1) % polygon.length];
            const inside = above ? a[axis] >= edge : a[axis] <= edge,
              next = above ? b[axis] >= edge : b[axis] <= edge;
            if (inside) clipped.push(a);
            if (inside !== next) {
              const t = (edge - a[axis]) / (b[axis] - a[axis]);
              clipped.push(a.map((v, k) => v + (b[k] - v) * t));
            }
          }
          polygon = clipped;
        }
        area +=
          Math.abs(
            polygon.reduce((sum, a, i) => {
              const b = polygon[(i + 1) % polygon.length];
              return sum + a[0] * b[1] - a[1] * b[0];
            }, 0),
          ) * 0.5;
      }
    }
  return area;
}
