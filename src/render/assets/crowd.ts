import {
  BufferAttribute,
  DataTexture,
  FloatType,
  Group,
  InstancedMesh,
  InstancedInterleavedBuffer,
  Matrix4,
  MeshBasicNodeMaterial,
  Mesh,
  RGBAFormat,
  type Node,
  type BufferGeometry,
  TextureNode,
} from 'three/webgpu';
import {
  attribute,
  instancedBufferAttribute,
  int,
  ivec2,
  mat4,
  positionGeometry,
  textureLoad,
  uniform,
  vec4,
  float,
  Fn,
  If,
  nodeObject,
} from 'three/tsl';
import { palette } from '../../assets/palette';

/** Joint-local rest bounds of one body part (model units), measured from the baked mesh. */
export interface WoundPartBounds {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}
/** Measured figure surface anchors for wound/cap placement. */
export interface WoundFrame {
  /** Local standing height in model units. */
  height: number;
  parts: Readonly<Record<string, WoundPartBounds>>;
}
export interface CrowdClip {
  /** Broad Alpha rigs share the head joint with the shoulders. The neck sits above its pivot. */
  neckCut?: { x: number; y: number; scale: number };
  /** Right wrist in the rest pose, for a rig whose hand joints sit out at the fingertips: a cut hand ends here. */
  wristCut?: readonly [number, number, number];
  /** The forearm joint sits in the palm and carries the whole hand. */
  palmForeArm?: boolean;
  /** An outfit's own `straightPalms`, where the rig it borrows does without. */
  straightPalms?: boolean;
  /** How far that hand may bend against its arm (`wristBend`). */
  wristBend?: number;
  /** How far hanging hands rise in a standing reach or shove (`handRaise`, degrees). */
  handRaise?: number;
  /** The outfit's own strikes on a borrowed rig (`ownStrikes`). */
  ownStrikes?: import('../../assets/viewTraits').AssetViewTraits['ownStrikes'];
  /** How far the forearm may twist against the upper arm before that turns along (`elbowTwist`). */
  elbowTwist?: number;
  /** A lost arm or leg goes at its triangles and shows the stump cap instead of folding into the clothes. 'joints': every cut. */
  stumpCaps?: boolean | 'painted' | 'joints' | 'folded';
  /** Outermost points of both hands (`handHull`), for figures whose blows must not drive them into the road. */
  hands?: readonly Float32Array[];
  /** The same points and those of the cuffs, for the palms that bear in a crawl or a rise (`PalmContacts`), and the arms' offsets in a joint row. */
  palms?: readonly import('../characters/handHull').PalmHull[];
  palmJoints?: readonly (readonly number[])[];
  /** What a crawling body can rest on (`crawlHulls`): the outermost points of a part, in its joint at `offset` of a row. */
  bearing?: readonly { part: string; offset: number; hull: Float32Array }[];
  /** Leg joints (offsets in a row) and shoe points of the crawl (`PalmContacts`). */
  crawlShoes?: readonly { joints: readonly number[]; hull: Float32Array; knee: NonNullable<CrowdClip['bearing']> }[];
  /** Discs of raw flesh inside the body wait for their cut (`markRawEnds`): the cut bits that have one. */
  rawEnds?: number;
  /** The sleeve closes over the raw ends of the upper arms: the wound is painted on the shoulder. */
  closedShoulder?: true;
  /** Right shoulder stump in the rest pose, for a rig whose arm joints sit at the elbows: a cut arm ends here. */
  shoulderCut?: readonly [number, number, number];
  /** Raw end of the upper arm, drawn out of the cloth by the skin's share in the lost forearm. In the frame of shoulderCut. */
  shoulderWound?: readonly [number, number, number];
  /** Where a lost head folds away: down in the collar, on the middle line of the rest pose. */
  headCut?: readonly [number, number, number];
  /** The rig is borrowed from a figure that keeps its motion traits to itself (`ownMotion`). */
  borrowedRig?: boolean;
  /** Its leg joints were moved into the drawn legs (`legSockets`). */
  seatedLegs?: boolean;
  /** Inverse rest matrices of the feet before that, in whose frames the rig stores its sole boxes. */
  soleRest?: readonly (readonly number[])[];
  /** Its rest joints are those of the nearest detail level (`fitFigure`), not of the rig this level was delivered with. */
  nearRest?: true;
  /** Right hip stump in the rest pose, for a rig whose leg joints sit outside the seat: a cut leg ends here. */
  hipCut?: readonly [number, number, number];
  cutInset?: number | readonly [limbs: number, elbow: number];
  shinDrop?: number;
  /** Its fists carry the crawl, so a lost leg does not lower the body. */
  fistCrawl?: boolean;
  /** How far a knuckle walker's fists came down onto the road at load (`seatFists`). */
  fistDrop?: number;
  /** The crawl rows already rest palms and knees on the floor; a cut must not lower them again. */
  groundedCrawl?: true;
  /** The joint that names the cloth of a loose skirt (`hangingSkirt: 'loose'`): never what a body rests on. */
  looseCloth?: number;
  /** That joint lays the front of the skirt over the knees (`hangingSkirt: 'draped'`), and lets it fall over them (`'kneeFall'`). */
  drapedSkirt?: boolean | 'kneeFall';
  /** The cloth of a skirt that hangs on a second joint as well (motion/skirtCloth.ts). */
  skirt?: import('../characters/motion/skirtCloth').SkirtPoints;
  /** An apron over both thighs (motion/apron.ts, panelSolver): whoever moves the legs of a row lays it again. */
  lapApron?: boolean;
  /** How high its boots swing in a run, in metres (AssetViewTraits.highStep). */
  highStep?: number;
  /** Its crawl rests on the drawn palms and knees. `palm` is the wrist height of a planted hand. */
  /** `planted`: its rows are a knee crawl whatever rig the figure borrows. `straight`: a sinking palm is
   * raised from the shoulder (`straightPalms`). `bulky`: its thick back holds the hips up when it lies, so the legs lie down
   * straight from there. */
  kneeCrawl?: { palm: number; planted?: true; straight?: boolean; bulky?: true };
  /** Its knee pivots sit just above the ankles: the drawn shin never turns over (`softShins`). */
  softShins?: boolean;
  /** Raised limbs of a lying body come down to the road (`limpFalls`). */
  limpFalls?: boolean | 'pack' | 'sprawled' | 'shins' | 'rolled' | 'heels';
  /** Depth (m) the back of a lying head's hair may sink into the road (`headSinkM`). */
  headSink?: number;
  /** Distance (m) the repaired body reaches from its feet along the floor; corpse placement keeps that strip clear of an Alpha. */
  deathReach?: number;
  parts: string[];
  frames: number;
  duration: number;
  matrices: number[] | Float32Array;
  /** Inverse rest matrix per part; a final GPU row supplies binds for weighted crowd vertices. */ binds?: Float32Array;
  /** Measured per-part rest surface, attached when the crowd bake is loaded. */
  woundFrame?: WoundFrame;
}
export function clipTexture(clip: CrowdClip): DataTexture {
  const texture = new DataTexture(
    clip.matrices instanceof Float32Array ? clip.matrices : new Float32Array(clip.matrices),
    clip.parts.length * 4,
    clip.frames,
    RGBAFormat,
    FloatType,
  );
  // Pose samples address atlas texels directly. Its identity UV matrix never changes;
  // TextureNode otherwise rebuilds it for every sampled column on every draw.
  texture.matrixAutoUpdate = false;
  texture.needsUpdate = true;
  return texture;
}
/** Typed-array pose atlases are neither image bitmaps nor render targets: Three's
 * dynamic flip-Y test is always false. Keep explicit texel coordinates and avoid
 * one object update/uniform per matrix-column sample (16 samples per pose).
 * TextureNode.clone retains this subclass, including civilian per-draw rebinding. */
class PoseTextureNode extends TextureNode {
  setupUV(_builder: unknown, uvNode: Node): Node {
    return uvNode;
  }
}
export const poseTexture = (texture: DataTexture) => nodeObject(new PoseTextureNode(texture));

export { packCrowdParts } from './crowdParts';
/** One texel per matrix column; shared by the crowd vertex shader and GPU readback probe. */
export function crowdMatrix(texture: DataTexture | TextureNode, part: Parameters<typeof int>[0], frame: Parameters<typeof int>[0]) {
  const atlas = texture instanceof DataTexture ? poseTexture(texture) : texture;
  const start = int(part).mul(4);
  const f = float(frame),
    low = f.floor(),
    alpha = f.fract();
  const column = (at: Node<'float'>, index: number) => textureLoad(atlas, ivec2(start.add(index), int(at)));
  const row = (at: Node<'float'>) => mat4(column(at, 0), column(at, 1), column(at, 2), column(at, 3));
  return Fn(() => {
    const result = row(low).toVar();
    // Contact-corrected rows are integers. Keep their identical upper-row
    // fetches out of the vertex shader; fractional baked poses still interpolate.
    If(alpha.greaterThan(0), () => {
      result.assign(result.mul(alpha.oneMinus()).add(row(low.add(1)).mul(alpha)));
    });
    return result;
  })();
}
/** Pose in part-local space before applying the instance's movement/heading. */
export function crowdPosition(
  instance: Node<'mat4'>,
  texture: DataTexture,
  part: Parameters<typeof int>[0],
  frame: Parameters<typeof int>[0],
  position: Node<'vec3'>,
) {
  return instance.mul(crowdMatrix(texture, part, frame).mul(vec4(position, 1))).xyz;
}
/** One instanced mesh per material; per-frame work is a scalar uniform update. */
export class Crowd extends Group {
  readonly frame = uniform(0);
  readonly clip: CrowdClip;
  readonly texture: DataTexture;
  readonly instanceCount: number;
  constructor(baked: Group, count: number) {
    super();
    this.instanceCount = count;
    baked.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    baked.traverse(n => {
      if (n instanceof Mesh) meshes.push(n);
    });
    const clip = baked.userData.crowd as CrowdClip | undefined;
    if (!clip) throw new Error('Missing crowd clip metadata');
    this.clip = clip;
    this.texture = clipTexture(clip);
    const transform = new Matrix4();
    for (const source of meshes) {
      const original = Array.isArray(source.material) ? source.material[0] : source.material;
      const token = original.name.replace(/^(pal|emi)_/, '');
      const material = new MeshBasicNodeMaterial({ color: palette[token] ?? '#ffffff' });
      // Restore part-local coordinates from the quantization transform before
      // the crowd shader applies its independently baked joint matrices.
      const geometry = (source.geometry as BufferGeometry).clone();
      for (const name of ['position', 'normal']) {
        const attribute = geometry.getAttribute(name);
        if (!attribute) continue;
        const values = new Float32Array(attribute.count * attribute.itemSize);
        for (let i = 0; i < attribute.count; i++)
          for (let channel = 0; channel < attribute.itemSize; channel++)
            values[i * attribute.itemSize + channel] = attribute.getComponent(i, channel);
        geometry.setAttribute(name, new BufferAttribute(values, attribute.itemSize));
      }
      geometry.applyMatrix4(source.matrixWorld);
      const mesh = new InstancedMesh(geometry, material, count);
      mesh.frustumCulled = false;
      for (let i = 0; i < count; i++) {
        transform.makeTranslation((i % 10) * 1.5, 0, Math.floor(i / 10) * 1.5);
        mesh.setMatrixAt(i, transform);
      }
      // NodeMaterial evaluates positionNode after its default instancing step.
      // Start from raw geometry and compose instance * part to avoid rotating offsets.
      const matrices = new InstancedInterleavedBuffer(mesh.instanceMatrix.array, 16, 1);
      mesh.onBeforeRender = () => {
        matrices.version = mesh.instanceMatrix.version;
      };
      const column = (offset: number) => instancedBufferAttribute(matrices, 'vec4' as const, 16, offset);
      const instance = mat4(column(0), column(4), column(8), column(12));
      material.positionNode = crowdPosition(instance, this.texture, attribute('_part_index', 'float'), this.frame, positionGeometry);
      this.add(mesh);
    }
  }
  setTime(time: number): void {
    this.frame.value = Math.round(((time % this.clip.duration) / this.clip.duration) * (this.clip.frames - 1));
  }
  dispose(): void {
    for (const child of this.children) {
      const mesh = child as InstancedMesh;
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
    this.texture.dispose();
    this.clear();
  }
}
