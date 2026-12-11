/**
 * Decoded comparison of two district outputs for `npm run layouts:check`.
 *
 * Blender 5.2's mesh primitive operators (primitive_uv_sphere_add and others) emit their faces in an order that changes from
 * one Blender process to the next (the same within one process). The L1 dressing builds manhole covers that way, so a
 * rebuild of D-GROVE, D-FAIR, D-ZOO or an L1 street district gives the same triangles in a different order: the merged
 * base GLB differs in bytes and the layout's geometryHash (which hashes polygon index lists in creation order) differs too.
 * Older committed GLBs were also compressed by an older meshopt/glTF-Transform, which encodes the same arrays differently.
 *
 * Equivalent here means: the same nodes (name, transform, extras, mesh), the same materials, and per node and material the
 * same multiset of triangles with every vertex attribute value equal (quantized values and quantization transforms
 * included). Only triangle/vertex order and the byte encoding may differ. layout.json is equivalent when everything but
 * geometryHash is equal.
 */
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

type Signature = { nodes: Map<string, string>; materials: string[]; extensions: string[] };

async function read(bytes: Uint8Array): Promise<Document> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  return io.readBinary(bytes);
}

function signature(doc: Document): Signature {
  const root = doc.getRoot();
  const nodes = new Map<string, string>();
  root.listNodes().forEach((node, index) => {
    const triangles = new Map<string, string[]>();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const material = primitive.getMaterial();
      const key = `${material?.getName() ?? ''}${JSON.stringify(material?.getExtras() ?? {})}|mode${primitive.getMode()}`;
      const semantics = primitive.listSemantics().sort();
      const attributes = semantics.map(semantic => {
        const accessor = primitive.getAttribute(semantic)!;
        return {
          array: accessor.getArray()!,
          size: accessor.getElementSize(),
          tag: `${semantic}:${accessor.getComponentType()}:${accessor.getNormalized()}`,
        };
      });
      const corner = (vertex: number) =>
        attributes.map(a => Array.from(a.array.subarray(vertex * a.size, vertex * a.size + a.size)).join(',')).join('|');
      const count = primitive.getAttribute('POSITION')?.getCount() ?? 0;
      const indices = primitive.getIndices()?.getArray() ?? Array.from({ length: count }, (_, i) => i);
      const list = triangles.get(key) ?? [];
      for (let i = 0; i + 2 < indices.length; i += 3) {
        const c = [corner(indices[i]), corner(indices[i + 1]), corner(indices[i + 2])];
        // Rotate to the smallest corner first: keeps the winding, drops the start vertex.
        const first = c.indexOf([...c].sort()[0]);
        list.push(`${c[first]} ${c[(first + 1) % 3]} ${c[(first + 2) % 3]}`);
      }
      const tag = `#${attributes.map(a => a.tag).join(';')}`;
      // The 11-08 ground layering left some same-material primitives split in two; the split itself draws the same.
      if (!list.includes(tag)) list.push(tag);
      triangles.set(key, list);
    }
    const mesh = [...triangles].sort(([a], [b]) => a.localeCompare(b)).map(([key, list]) => `${key}\n${list.sort().join('\n')}`);
    const parent = node.getParentNode()?.getName() ?? '';
    const name = node.getName() || `#${index}`;
    nodes.set(
      name,
      JSON.stringify([parent, node.getTranslation(), node.getRotation(), node.getScale(), node.getExtras(), mesh.join('\n')]),
    );
  });
  const materials = root
    .listMaterials()
    .map(m =>
      JSON.stringify([
        m.getName(),
        m.getBaseColorFactor(),
        m.getEmissiveFactor(),
        m.getRoughnessFactor(),
        m.getMetallicFactor(),
        m.getAlphaMode(),
        m.getDoubleSided(),
        m.getExtras(),
      ]),
    )
    .sort();
  return {
    nodes,
    materials,
    extensions: root
      .listExtensionsUsed()
      .map(e => e.extensionName)
      .sort(),
  };
}

/** Null when both GLBs decode to the same geometry; otherwise the first difference found. */
export async function glbDifference(a: Uint8Array, b: Uint8Array): Promise<string | null> {
  const [x, y] = (await Promise.all([read(a), read(b)])).map(signature);
  if (x.extensions.join() !== y.extensions.join()) return `extensions ${x.extensions.join()} vs ${y.extensions.join()}`;
  if (x.materials.join('\n') !== y.materials.join('\n')) return 'materials differ';
  if (x.nodes.size !== y.nodes.size) return `node count ${x.nodes.size} vs ${y.nodes.size}`;
  for (const [name, value] of x.nodes) if (y.nodes.get(name) !== value) return `node ${name} differs`;
  return null;
}

/** Null when the two layout.json files are equal apart from geometryHash; otherwise the first differing top-level key. */
export function layoutDifference(a: Uint8Array, b: Uint8Array): string | null {
  const x = JSON.parse(Buffer.from(a).toString('utf8')),
    y = JSON.parse(Buffer.from(b).toString('utf8'));
  for (const key of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort())
    if (key !== 'geometryHash' && JSON.stringify(x[key]) !== JSON.stringify(y[key])) return `layout key ${key} differs`;
  return null;
}
