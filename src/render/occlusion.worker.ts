import { BufferGeometry, BufferAttribute } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

self.onmessage = ({ data }) => {
  const { position, index, groups, drawRange } = data;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  if (index) geometry.setIndex(new BufferAttribute(index, 1));
  geometry.groups = groups;
  geometry.drawRange = drawRange;
  const tree = new MeshBVH(geometry, { indirect: true });
  const result = MeshBVH.serialize(tree, { cloneBuffers: false });
  const transfer: Transferable[] = [...result.roots];
  if (result.indirectBuffer) transfer.push(result.indirectBuffer.buffer as ArrayBuffer);
  if (result.index) transfer.push(result.index.buffer as ArrayBuffer);
  self.postMessage(result, { transfer });
};
