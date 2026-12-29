import { attribute, cameraPosition, luminance, mix, normalWorld, positionWorld, positionGeometry, varying, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import type { Materials } from '../Materials';
import { noise } from '../SurfaceDetail';
import { staticLightPower } from '../assets/staticBatch';
import { Box3, Float32BufferAttribute, Vector3, type BufferGeometry } from 'three';

/** A few LODs combine the panes of the entire house in one material
 * primitive. Recover the local coordinates from the connected islands
 * in that primitive. A lamp or fanlight stays on the old illumination. */
export function paneCoordinates(geometry: BufferGeometry) {
  const { position } = geometry.attributes;
  const index = geometry.getIndex();
  if (!index) return 0;
  const parent = new Int32Array(position.count).fill(-1);
  function island(i: number) {
    if (parent[i] < 0) parent[i] = i;
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = island(index.getX(i));
    parent[island(index.getX(i + 1))] = a;
    parent[island(index.getX(i + 2))] = a;
  }
  const point = new Vector3();
  const bounds = new Map<number, Box3>();
  for (let i = 0; i < parent.length; i++) {
    if (parent[i] < 0) continue;
    const k = island(i);
    parent[i] = k;
    const box = bounds.get(k) ?? new Box3();
    box.expandByPoint(point.fromBufferAttribute(position, i));
    bounds.set(k, box);
  }
  const data = new Float32Array(position.count * 4);
  let count = 0;
  for (let i = 0; i < parent.length; i++) {
    if (parent[i] < 0) continue;
    const box = bounds.get(parent[i])!;
    const size = box.getSize(point);
    const horizontal = size.x > size.z ? 0 : 2;
    const width = Math.max(size.x, size.z);
    if (width < 0.39 || size.y < 0.51 || Math.min(size.x, size.z) > 0.135) continue;
    data[4 * i] = (position.getComponent(i, horizontal) - box.min.getComponent(horizontal)) / width;
    data[4 * i + 1] = (position.getY(i) - box.min.y) / size.y;
    data[4 * i + 2] = 1;
    const c = box.getCenter(point);
    data[4 * i + 3] = 0.5 + 0.5 * Math.sin(c.x * 2.836 + c.y * 1.275 + c.z * 6.274);
    count++;
  }
  if (count) geometry.setAttribute('_pane', new Float32BufferAttribute(data, 4));
  return count;
}

/** The curtains and the pendant hang behind the glass at different depths.
 * The pale band across them follows the reflected street, with the lamp
 * itself on the same circuit as the original house window. */
export function houseGlass(materials: Materials) {
  const pane = attribute('_pane', 'vec4');
  const view = cameraPosition.sub(positionWorld).normalize();
  const tangent = vec3(0, 1, 0).cross(normalWorld);
  const direction = vec2(view.dot(tangent), view.y).div(view.dot(normalWorld).abs().max(0.52));
  const inside = pane.xy.sub(direction.mul(0.091));
  const room = pane.xy.sub(direction.mul(0.183));
  const lampX = room.x.sub(pane.w.mul(0.25).add(0.375)).abs();
  const cord = lampX.smoothstep(0.005, 0.019).oneMinus().mul(room.y.smoothstep(0.615, 0.643));
  const shade = lampX
    .add(room.y.sub(0.56).mul(0.43))
    .smoothstep(0.108, 0.131)
    .oneMinus()
    .mul(room.y.sub(0.595).abs().smoothstep(0.044, 0.063).oneMinus());
  const wall = mix(vec3(0.063, 0.153, 0.195), vec3(0.391, 0.195, 0.106), pane.w)
    .mul(room.y.smoothstep(-0.2, 0.82).mul(0.77).add(0.26))
    .mul(cord.mul(-0.7).add(1));
  const edge = inside.x.sub(0.5).abs().sub(inside.y.sub(0.334).pow2().mul(0.53));
  const gathering = edge.sub(pane.w.mul(0.088)).smoothstep(0.26, 0.289);
  const weave = edge.mul(86).sin().mul(0.186).add(0.702);
  const linen = mix(vec3(0.57, 0.785, 0.814), vec3(1, 0.738, 0.477), pane.w).mul(weave);
  const fabric = mix(wall, linen, gathering);
  const reflected = pane.x.mul(0.512).add(pane.y).add(direction.x.mul(0.216)).sub(pane.w.mul(0.168));
  const sky = reflected.smoothstep(0.611, 0.998);
  const streak = reflected.sub(0.732).abs().smoothstep(0.044, 0.086).oneMinus();
  const edgeShade = pane.xy.sub(0.5).abs();
  const recess = edgeShade.x.max(edgeShade.y).smoothstep(0.335, 0.505).mul(-0.395).add(1);
  const glass = mix(fabric, vec3(0.213, 0.49, 0.601), sky.mul(0.43))
    .add(vec3(0.18, 0.243, 0.247).mul(streak))
    .mul(recess);

  const base = varying(materials.sample(attribute('_palette', 'float')));
  const source = base.div(luminance(base).max(0.001));
  const light = staticLightPower(materials);
  const glow = vec3(1, 0.547, 0.18)
    .mul(shade.mul(1.47).add(0.173))
    .mul(gathering.mul(-0.791).add(1))
    .mul(light)
    .add(vec3(0.046, 0.083, 0.104).mul(sky));
  const material = materials.shaded(mix(base, glass, pane.z), mix(source.mul(light).mul(2), glow, pane.z));
  material.userData.batchFeatures = 'surface:house-windows';
  material.name = 'emi_static-windows';
  return material;
}

export const cedarFences = new Set(['prop.privacy-fence']);

/** Saw marks curve around the knots. Boards take up stain at different
 * rates and get cooler in the damp strip beneath the bottom rail. */
export function cedar(swatch: Node<'vec3'>) {
  const point = positionGeometry;
  const height = point.y;
  const board = point.z.add(1.104).div(0.158);
  const slat = board.floor();
  const u = board.fract();
  const stain = noise(vec2(slat.mul(4.713), slat.mul(0.143)));
  const knot = vec2(u.sub(0.487).add(stain.sub(0.5).mul(0.619)), height.sub(stain.mul(0.952)).sub(0.387).mul(3)).length();
  const grain = noise(vec2(board.mul(5.36).add(knot.smoothstep(0.091, 0.644)), height.mul(1.155)));
  const flank = u.sub(0.5).abs().smoothstep(0.375, 0.484).mul(-0.252).add(1);
  const swirl = grain.mul(0.276).add(stain.mul(0.405)).add(0.647).mul(flank).mul(knot.smoothstep(0.043, 0.231).mul(0.331).add(0.669));
  const boards = point.x.abs().smoothstep(0.052, 0.071).oneMinus().mul(point.z.abs().smoothstep(1.036, 1.118).oneMinus());
  const frame = noise(vec2(point.z.mul(1.406), height.mul(57)))
    .mul(0.185)
    .add(0.764);
  const value = mix(frame, swirl, boards);
  return varying(swatch)
    .mul(value)
    .mul(mix(vec3(0.54, 0.736, 0.837), vec3(1, 0.977, 0.968), height.smoothstep(0.1, 0.514)));
}
