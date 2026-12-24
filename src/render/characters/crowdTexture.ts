import { InterleavedBuffer, InterleavedBufferAttribute, Mesh, type BufferGeometry, type Object3D, type Texture, type Vector3 } from 'three';
import { NodeUpdateType, type TextureNode } from 'three/webgpu';

/** Shared shader graphs bind each living or frozen page's own atlas before drawing.
 * Keep live resources outside serializable geometry metadata. */
export interface CrowdSurfaceBinding {
  bind(): void;
  textures: Texture[];
  pose?: Texture;
  bindRow?: number;
  figure?: CrowdFigurePaint;
}
/** What a figure keeps of its own while its material graph is shared with others. */
export interface CrowdFigurePaint {
  /** Daylight on its grazing edges. */
  edge: Vector3;
  /** 1: skin, hair and cloth take the entity's tints. 0: painted as authored. */
  dyed: number;
  /** 1: whole red eyeballs. 0: a drawn iris. */
  redBalls: number;
  /** Strength of the coloured outline of a resident. */
  outline?: number;
}
export const crowdSurfaceBindings = new WeakMap<BufferGeometry, CrowdSurfaceBinding>();

/** Three selects sampler declarations when it builds the graph. Share only
 * across compatible texture layouts, even when two rigs use the same UVs.
 * Dimensions and image identity can vary per draw. */
export function crowdTextureLayout(map: Texture): string {
  return [
    map.colorSpace,
    map.type,
    map.format,
    map.internalFormat,
    map.channel,
    map.minFilter,
    map.magFilter,
    map.wrapS,
    map.wrapT,
    map.flipY,
    map.premultiplyAlpha,
  ].join('/');
}

/** Shader graphs may be shared, while each render object owns its texture binding. Update inside Three's per-object node
 * phase, including shadow and frozen-page draws, instead of leaving a shared graph on the last atlas.
 * It has to be the `update` phase, right before the bindings are read. In the `updateBefore` phase the first lit draw of a
 * frame also renders the shadow maps, and their last figure left its own pose texture in the node: the lit crowd took
 * strangers' poses, and whoever had no row in that texture was not drawn at all. */
export function crowdTextureForDraw<T extends TextureNode>(node: T, pose = false): T {
  const update = node.update.bind(node);
  node.update = frame => {
    const surface = crowdSurfaceBindings.get((frame.object as Mesh).geometry);
    const texture = pose ? surface?.pose : surface?.textures[0];
    if (texture) node.value = texture;
    return update(frame);
  };
  // TextureNode.setup in r186 resets updateType to NONE for explicit UVs.
  Object.defineProperty(node, 'updateType', { get: () => NodeUpdateType.OBJECT, set: () => {} });
  return node;
}

/** A crowd draws one opaque atlas. All of its source parts must share that map. */
export function crowdTexture(root: Object3D): Texture | undefined {
  let atlas: Texture | undefined;
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      const map = (material as typeof material & { map?: Texture }).map;
      if (!map) continue;
      if (atlas && atlas !== map) throw new Error('Crowd requires one shared base-colour atlas');
      atlas = map;
    }
  });
  if (!atlas) throw new Error('Textured crowd has no base-colour atlas');
  return atlas;
}
/** One static buffer leaves room for matrix and instance state on both backends. */
export function interleaveTexturedCrowd(geometry: BufferGeometry): void {
  if (geometry.hasAttribute('uv')) interleaveCrowdSurface(geometry);
}
/** Interleave the immutable per-vertex surface, including the alternate civilian grip and scalp positions, into one
 * buffer. Frozen corpse pages bind placement, colour and three instance channels on top (<= 7 buffers). */
export function interleaveCrowdSurface(geometry: BufferGeometry): void {
  const names = ['position', 'normal', 'color', 'uv', '_parts', '_skin', '_gripPosition'].filter(name => geometry.hasAttribute(name));
  const attributes = names.map(name => geometry.getAttribute(name));
  const stride = attributes.reduce((sum, a) => sum + a.itemSize, 0);
  const buffer = new InterleavedBuffer(new Float32Array(attributes[0].count * stride), stride);
  let offset = 0;
  attributes.forEach((a, channel) => {
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) buffer.array[i * stride + offset + c] = a.getComponent(i, c);
    geometry.setAttribute(names[channel], new InterleavedBufferAttribute(buffer, a.itemSize, offset));
    offset += a.itemSize;
  });
}
