import { Box3, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import type { GaitStyle } from './GaitStyle';

/** Reconstructed shoes may extend beyond the library's short heel/toe probes.
 * Store four sole corners in each foot's local bind frame, once per crowd batch. */
export function authoredSoles(root: Object3D, fitted = false): Vector3[][] | undefined {
  if (root.getObjectByName('root')?.userData.meshSoles !== true) return;
  const declared = root.getObjectByName('root')?.userData.soleBounds as number[][] | undefined;
  root.updateMatrixWorld(true);
  if (declared) {
    // Preserve the heel and toe for roll. A donor box below the bind floor
    // must not lift a fitted body whose actual shoe samples already set clearance.
    const ankle = root.getObjectByName('footL')!;
    const floor = fitted ? -ankle.matrixWorld.elements[13] / ankle.getWorldScale(new Vector3()).y : -Infinity;
    return declared.map(b => [b[0], b[3]].flatMap(x => [b[2], b[5]].map(z => new Vector3(x, Math.max(floor, b[1]), z))));
  }
  return ['footL', 'footR'].map(name => {
    const foot = root.getObjectByName(name)!,
      inverse = new Matrix4().copy(foot.matrixWorld).invert();
    const bounds = new Box3(),
      point = new Vector3(),
      relative = new Matrix4();
    foot.traverse(node => {
      if (!(node instanceof Mesh) || !node.visible) return;
      relative.copy(inverse).multiply(node.matrixWorld);
      const p = node.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) bounds.expandByPoint(point.fromBufferAttribute(p, i).applyMatrix4(relative));
    });
    return [bounds.min.x, bounds.max.x].flatMap(x => [bounds.min.z, bounds.max.z].map(z => new Vector3(x, bounds.min.y, z)));
  });
}
/** How a figure's feet roll: over the edges of its own soles, or not at all. */
export function soleRoll(soles: Vector3[][] | undefined, drawn: Vector3[][] = []): Pick<GaitStyle, 'footRoll' | 'toe' | 'heel'> {
  if (!rollableSoles(soles)) return { footRoll: 0 };
  const x = [...(soles ?? []), ...drawn].flat().map(p => p.x);
  return !x.length ? {} : { toe: Math.max(...x), heel: -Math.min(...x) };
}
/** An authored sole box that does not span its own ankle (the shared Alpha body's right foot reaches 0.3-1.05 m
 * ahead of it) has no toe edge the heel-to-toe roll can pivot on: rolled about the generic toe, its far edge sank
 * up to 40 cm and the sole clearance lifted the whole figure off its plants. Such soles plant flat, like the Mega's. */
export function rollableSoles(soles: Vector3[][] | undefined): boolean {
  // A box reaching far beyond any toe (the shared firefighter rig, 0.38 m) sinks its edge the same way.
  return !soles?.some(points => points.every(p => p.x > 0) || points.every(p => p.x < 0) || points.some(p => p.x > 0.32));
}
