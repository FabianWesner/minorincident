import { Group, Mesh, MeshBasicNodeMaterial, TorusGeometry, ConeGeometry } from 'three/webgpu';
import { objectiveRingRadius } from '../presentation/markerAnchor';
import { objectiveView, storyHidesHud } from '../presentation/objectiveView';
import type { SimWorld } from '../sim/root/SimWorld';
import type { LevelMarkerPresentation } from './levelView';
/** Resolve the marker on its walkable layer, including paving/roof edges, rather than an obsolete authored street height. */
export function markerSurfaceY(world: SimWorld, anchor: { x: number; z: number; y?: number }): number {
  if (anchor.y !== undefined && anchor.y < 0) return anchor.y;
  const feet = (world.entities?.get(1)?.transform.y ?? 0.7) - 0.7;
  const layer = anchor.y && Math.abs(anchor.y) > 0.05 ? anchor.y : feet;
  return Math.max(anchor.y ?? 0, world.systems.districts?.supportBelow(anchor.x, anchor.z, layer) ?? 0);
}
/** Shared geometries; no per-frame marker allocation or renderer state read by sim. */
export class ObjectiveMarker extends Group {
  private readonly material = new MeshBasicNodeMaterial({
    color: '#ffcf77',
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  private readonly ringMaterial = new MeshBasicNodeMaterial({
    color: '#ffcf77',
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  private readonly ring = new Mesh(new TorusGeometry(objectiveRingRadius - 0.05, 0.05, 6, 24), this.ringMaterial);
  private ringRadius = objectiveRingRadius;
  private readonly arrow = new Mesh(new ConeGeometry(0.25, 0.5, 4), this.material);
  constructor(private readonly world: SimWorld) {
    super();
    this.ring.renderOrder = 94;
    this.arrow.renderOrder = 95;
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.08;
    this.arrow.rotation.z = Math.PI;
    this.arrow.position.y = 2;
    this.add(this.ring, this.arrow);
  }
  // G-08: no ring or ground cue moves with the player and nothing steers the route; only fixed destination markers.
  // This marker draws the single current objective at the ring anchor of the objective view.
  update(_storyShot?: boolean, zoomScale = 1, options?: { hidden?: boolean; throughWalls?: boolean; street?: boolean; ring?: LevelMarkerPresentation['ring'] }): void {
    const mission = this.world.systems.missions,
      { anchor, reached } = options?.ring ?? objectiveView(mission, undefined).ring;
    // From street height a wall must hide both parts of the destination.
    this.ringMaterial.depthTest = !!options?.street || !options?.throughWalls;
    this.arrow.material = options?.street ? this.ringMaterial : this.material;
    this.material.color.set(reached ? '#71e8a3' : '#ffcf77');
    this.ringMaterial.color.copy(this.material.color);
    this.arrow.visible = !reached;
    // Camera pull-backs retain the active waypoint, so guidance survives the reveal.
    this.visible = !storyHidesHud(this.world) && mission?.state.phase === 'playing' && !options?.hidden && !!anchor;
    this.scale.setScalar(Math.max(1, zoomScale));
    // The trigger uses the anchor radius (2 m by default, with authored
    // exceptions such as the 1.4 m cellar). Keep the visible outer edge
    // of the torus on that same radius so the interaction cue matches play.
    const radius = anchor?.radius ?? 2;
    if (radius !== this.ringRadius) {
      this.ring.geometry.dispose();
      this.ring.geometry = new TorusGeometry(radius - 0.05, 0.05, 6, 48);
      this.ringRadius = radius;
    }
    this.ring.scale.setScalar(1 / this.scale.x);
    if (anchor) this.position.set(anchor.x, markerSurfaceY(this.world, anchor), anchor.z);
  }
  dispose(): void {
    this.ring.geometry.dispose();
    this.arrow.geometry.dispose();
    this.material.dispose();
    this.ringMaterial.dispose();
    this.clear();
  }
}

/** Test-only seam: the same ObjectiveMarker typed with its private members exposed, so tests can drive them directly.
 * Production code must not import it (eslint: `testInternals` imports are allowed in tests/ only). */
export const testInternals = (target: ObjectiveMarker) => target as unknown as { ring: ObjectiveMarker['ring'] };
