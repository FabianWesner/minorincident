import type { CrowdLook } from './CrowdAppearance';
import { Mesh, type Object3D, Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdPosePalette } from './CrowdPosePalette';
import { pickBodies } from './PickBodies';
import { authoredSoles } from './footSoles';

/** Draw-submission and ankle probes, read only by the query-gated test API. */
export class CrowdFigureProbe {
  /** QA builds keep `figures` index-aligned with the instances of the batch or corpse page that owns this probe. */
  readonly recording = __QA_HOOKS__;
  private readonly enabled = __QA_HOOKS__ && typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');
  /** Native timing retains submission proof without collecting footwork diagnostics. */
  readonly details =
    __QA_HOOKS__ && (typeof location === 'undefined' || new URLSearchParams(location.search).get('crowdProbe') !== 'drawn');
  /** Detail tier of the batch that drew the figure (guards against close figures in the far silhouette tier). */
  lod?: 'lod0' | 'lod1' | 'lod2';
  readonly figures: {
    appearance?: CrowdLook;
    severance?: number;
    id: number;
    instanceKey?: string;
    lod?: 'lod0' | 'lod1' | 'lod2';
    clip: string;
    phase: number;
    drawn: boolean;
    feet: number[][];
    scale?: number[];
    soles?: number[][];
    joints?: Record<string, number[]>;
    forward?: number[];
  }[] = [];
  /** Scene Lab: also record every rig part pivot (world metres) and the figure's forward axis. */
  static joints = false;
  private readonly matrix = new Matrix4();
  private readonly point = new Vector3();
  begin(): void {
    if (__QA_HOOKS__) this.figures.length = 0;
  }
  draw(): void {
    if (__QA_HOOKS__) for (const figure of this.figures) figure.drawn = true;
  }
  /** Sole (heel/toe) points need the rest ankle height in foot-local units (CrowdLocomotion.sole). */
  sole = 0;
  private animalSoles: { part: string; heel: Vector3; toe: Vector3 }[] = [];
  /** Probe actual paw/hoof geometry, never the animal rig's dummy humanoid feet. */
  animal(model: Object3D): void {
    if (!__QA_HOOKS__) return;
    model.updateMatrixWorld(true);
    const declared = model.getObjectByName('root')?.userData.animalSoles as Record<string, number[][]> | undefined;
    if (declared && Object.keys(declared).length) {
      this.animalSoles = Object.entries(declared).map(([part, points]) => ({
        part,
        heel: new Vector3().fromArray(points[0]),
        toe: new Vector3().fromArray(points.at(-1)!),
      }));
      return;
    }
    // Reconstructed bipeds retain humanoid ankle aliases. Their fitted sole
    // bounds describe the broad drawn shoes, including asymmetric Mega feet.
    const biped = model.getObjectByName('root')?.userData.meshSoles === true ? authoredSoles(model) : undefined;
    if (biped) {
      this.animalSoles = biped.map((points, side) => ({ part: side ? 'footR' : 'footL', heel: points[0], toe: points.at(-1)! }));
      return;
    }
    this.animalSoles = ['FL', 'FR', 'BL', 'BR'].flatMap(side => {
      const part = model.getObjectByName(`paw${side}`) ?? model.getObjectByName(`leg${side}`);
      if (!part) return [];
      const vertices: Vector3[] = [];
      part.traverse(node => {
        if (!(node instanceof Mesh)) return;
        const positions = node.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++)
          vertices.push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld));
      });
      if (!vertices.length) return [];
      const bottom = Math.min(...vertices.map(point => point.y));
      const sole = vertices.filter(point => point.y <= bottom + 0.002).sort((a, b) => a.x - b.x);
      return [{ part: part.name, heel: part.worldToLocal(sole[0].clone()), toe: part.worldToLocal(sole[sole.length - 1].clone()) }];
    });
  }
  add(
    id: number,
    clip: string,
    phase: number,
    instance: Matrix4,
    palette: CrowdPosePalette,
    frame: number,
    outgoing: number,
    weight: number,
    geometry?: BufferGeometry,
    cutMask = 0,
  ): void {
    pickBodies.add(id, instance, palette, frame, outgoing, weight, geometry, cutMask);
    if (!__QA_HOOKS__ || !this.enabled) return;
    if (!this.details && !CrowdFigureProbe.joints) {
      this.figures.push({ id, lod: this.lod, clip, phase, drawn: false, feet: [] });
      return;
    }
    // Ordinary test/perf snapshots need two feet, not a newly allocated full
    // skeleton per figure per frame. Scene Lab still records every requested joint.
    const pose = CrowdFigureProbe.joints || this.animalSoles.length ? palette.pose(frame, outgoing, weight) : undefined;
    const partMatrix = (part: number) =>
      pose ? this.matrix.fromArray(pose, part * 16) : palette.part(frame, outgoing, weight, part, this.matrix);
    const visible = (name: string) =>
      !(cutMask & ({ footL: 4, footR: 8, pawFL: 1, pawFR: 2, pawBL: 4, pawBR: 8, legFL: 1, legFR: 2, legBL: 4, legBR: 8 }[name] ?? 0));
    const animalSoles = cutMask ? this.animalSoles.filter(sole => visible(sole.part)) : this.animalSoles;
    const footNames = ['footL', 'footR'].filter(visible);
    const feet =
      animalSoles.length && pose
        ? animalSoles.map(({ part, heel, toe }) => {
            const index = palette.clip.parts.indexOf(part);
            if (index < 0) return [];
            this.matrix.fromArray(pose, index * 16).premultiply(instance);
            return this.point.copy(heel).add(toe).multiplyScalar(0.5).applyMatrix4(this.matrix).toArray();
          })
        : footNames.map(name => {
            const part = palette.clip.parts.indexOf(name);
            if (part < 0) return [];
            partMatrix(part);
            return this.point.setFromMatrixPosition(this.matrix).applyMatrix4(instance).toArray();
          });
    // Heel and toe contact points per foot (same offsets as the footwork solver), for model-free slide probes.
    const soles =
      animalSoles.length && pose
        ? animalSoles.flatMap(({ part, heel, toe }) => {
            const index = palette.clip.parts.indexOf(part);
            if (index < 0) return [];
            this.matrix.fromArray(pose, index * 16).premultiply(instance);
            return [heel, toe].map(point => this.point.copy(point).applyMatrix4(this.matrix).toArray());
          })
        : this.sole
          ? footNames.flatMap(name => {
              const part = palette.clip.parts.indexOf(name);
              if (part < 0) return [];
              partMatrix(part).premultiply(instance);
              return [-0.05, 0.085].map(x => this.point.set(x, -this.sole, 0).applyMatrix4(this.matrix).toArray());
            })
          : undefined;
    let joints: Record<string, number[]> | undefined, forward: number[] | undefined;
    if (pose) {
      joints = {};
      for (const [part, name] of palette.clip.parts.entries())
        joints[name] = this.point
          .setFromMatrixPosition(this.matrix.fromArray(pose, part * 16))
          .applyMatrix4(instance)
          .toArray();
      forward = this.point.set(1, 0, 0).transformDirection(instance).toArray();
    }
    const scale = this.point.setFromMatrixScale(instance).toArray();
    this.figures.push({
      id,
      lod: this.lod,
      clip,
      phase,
      drawn: false,
      feet,
      scale,
      soles,
      joints,
      forward,
      ...(cutMask ? { severance: cutMask } : {}),
    });
  }
}
