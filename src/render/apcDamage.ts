import type { VehicleState } from '../sim/vehicles/types';
import type { EntitySnapshot } from '../sim/world/types';
import { vehicleTraits } from '../data/vehicles';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BufferGeometry,
  MeshBasicNodeMaterial,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshLambertNodeMaterial,
} from 'three/webgpu';

/** 48 overlay triangles at every LOD, appended to the existing transport roof draw. Local coordinates match the shared unarmed APC. */
export class ApcDamage extends Group {
  readonly dents: Mesh;
  readonly glass: Mesh;
  private readonly lamps: { material: import('three').Material & { color: Color }; color: Color; brake: boolean }[] = [];
  private roof?: Mesh;
  private roofVertices = 0;
  private dentVertices = 0;
  stage = 0;
  lightsOn = true;
  /** Apply the declared stage consumer to an installed damage model. */
  pose(state: VehicleState, time: number): void { this.update(state.stage ?? 0, time, state.braking); }
  constructor(model: import('three').Object3D) {
    super();
    this.name = 'apc-damage';
    const positions: number[] = [],
      colors: number[] = [];
    const triangle = (a: number[], b: number[], c: number[], hex: string) => {
      positions.push(...a, ...b, ...c);
      const rgb = new Color(hex).toArray();
      colors.push(...rgb, ...rgb, ...rgb);
    };
    // Broad buckled panel scars: a dark recessed centre and a pale folded edge, on both flanks and bonnet.
    for (const side of [-1, 1])
      for (const x of [-0.55, 0.55]) {
        const z = side * (x > 0 ? 1.28 : 1.24);
        triangle([x - 0.38, 1.48, z], [x + 0.32, 1.36, z], [x + 0.12, 1.67, z], '#393d2b');
        triangle([x - 0.38, 1.48, z], [x + 0.12, 1.67, z], [x - 0.22, 1.72, z], '#b1ad7b');
        triangle([x - 0.38, 1.48, z], [x + 0.32, 1.36, z], [x - 0.1, 1.4, z], '#777559');
      }
    for (const z of [-0.65, 0.55]) {
      triangle([2.15, 1.676, z - 0.25], [2.6, 1.403, z], [2.32, 1.573, z + 0.25], '#383b2b');
      triangle([2.15, 1.676, z - 0.25], [2.32, 1.573, z + 0.25], [2.2, 1.646, z + 0.3], '#b1ad7b');
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.dents = new Mesh(geometry, new MeshLambertNodeMaterial({ vertexColors: true, side: DoubleSide }));
    this.add(this.dents);
    const cracks: number[] = [];
    const line = (a: number[], b: number[], width: number, axis: number) => {
      const aa = [...a],
        bb = [...b];
      aa[axis] += width;
      bb[axis] += width;
      cracks.push(...a, ...b, ...aa, ...aa, ...b, ...bb);
    };
    // Vision blocks on the sloped glacis (the original glass survives all authored LODs).
    for (const z of [-0.48, 0.48])
      for (const [dz, dy] of [
        [-0.21, 0.06],
        [0.22, -0.05],
        [-0.12, -0.055],
        [0.13, 0.065],
      ]) {
        const y = 2.015 + dy;
        line([1.783, 2.015, z], [1.783 - dy * 0.61, y, z + dz], 0.025, 2);
      }
    // Fallback transport glazing: roof and side panes remain readable behind these sparse cracks.
    for (const z of [-1.274, 1.274])
      for (const [dx, dy] of [
        [-0.34, 0.22],
        [0.32, -0.2],
        [-0.24, -0.18],
        [0.18, 0.25],
      ])
        line([0.72, 1.95, z], [0.72 + dx, 1.95 + dy, z], 0.035, 0);
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(cracks, 3));
    g.computeVertexNormals();
    const crackColor = new Color('#d1ded5').toArray();
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: cracks.length / 3 }, () => crackColor).flat(), 3));
    this.glass = new Mesh(g, this.dents.material);
    this.add(this.glass);
    const roof = model.getObjectByName('transportRoof');
    if (roof instanceof Mesh) {
      // Append overlays to the existing roof draw. Draw ranges accumulate without a material or draw per stage.
      this.roof = roof;
      const base = roof.geometry.toNonIndexed();
      base.deleteAttribute('uv');
      this.roofVertices = base.getAttribute('position').count;
      this.dentVertices = geometry.getAttribute('position').count;
      for (const overlay of [geometry, g]) {
        const count = overlay.getAttribute('position').count;
        overlay.setAttribute('cabOpacity', new Float32BufferAttribute(new Float32Array(count).fill(1), 1));
        // Broken glass catches moonlight even on the shaded flank; the intact pane and armor stay unlit.
        overlay.setAttribute('cabCrack', new Float32BufferAttribute(new Float32Array(count).fill(overlay === g ? 1 : 0), 1));
      }
      const merged = mergeGeometries([base, geometry, g])!;
      base.dispose();
      roof.geometry.dispose();
      roof.geometry = merged;
      this.remove(this.dents, this.glass);
    }
    const seen = new Set<import('three').Material>();
    for (const name of ['lightsFront', 'lightsBrake'])
      model.getObjectByName(name)?.traverse(node => {
        if (!(node instanceof Mesh)) return;
        // Lamps must be owned by this vehicle; the registry's shared emitting material cannot be extinguished globally.
        const own = (material: import('three').Material) => {
          const original = material as import('three').Material & { color?: Color };
          const glow = (original.color ?? new Color('#ffffff')).clone(),
            strength = Number(original.userData.emissiveStrength ?? 0);
          // Preserve E25's luminance-normalized HDR emission when replacing the shared palette shader.
          if (strength > 0) glow.multiplyScalar(strength / Math.max(0.001, 0.2126 * glow.r + 0.7152 * glow.g + 0.0722 * glow.b));
          const copy = new MeshBasicNodeMaterial({ color: glow });
          if ('color' in copy && !seen.has(copy)) {
            const m = copy as (typeof this.lamps)[number]['material'];
            this.lamps.push({ material: m, color: m.color.clone(), brake: name === 'lightsBrake' });
            seen.add(copy);
          }
          return copy;
        };
        // A single-material GLTF mesh has no geometry groups: converting it to an array would omit its draw.
        node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
      });
    model.add(this);
    this.update(0, 0);
  }
  update(stage: number, tick: number, braking = false): void {
    if (this.roof)
      this.roof.geometry.setDrawRange(
        0,
        this.roofVertices + (stage >= 1 ? this.dentVertices : 0) + (stage >= 2 ? this.glass.geometry.getAttribute('position').count : 0),
      );
    this.stage = stage;
    this.dents.visible = stage >= 1;
    this.glass.visible = stage >= 2;
    this.lightsOn = stage < 3 || (stage === 3 && Math.floor(tick / 9) % 7 === 0);
    for (const lamp of this.lamps)
      lamp.material.color.copy(lamp.color).multiplyScalar(this.lightsOn ? (lamp.brake ? (braking ? 4 : 0.15) : 1) : 0);
  }
  snapshot() {
    return {
      stage: this.stage,
      dents: this.dents.visible,
      glass: this.glass.visible,
      lightsOn: this.lightsOn,
      smoke: this.stage >= 3 ? (this.stage === 4 ? 'heavy' : 'light') : 'none',
      overlayTriangles: (this.dents.geometry.getAttribute('position').count + this.glass.geometry.getAttribute('position').count) / 3,
    };
  }
  dispose(): void {
    for (const mesh of [this.dents, this.glass]) {
      mesh.geometry.dispose();
    }
    (this.dents.material as MeshLambertNodeMaterial).dispose();
    for (const lamp of this.lamps) lamp.material.dispose();
    this.removeFromParent();
  }
}

/** The `LevelViews.vehicleDamageModel` slot for an armoured hull whose damage is staged (L9's mission APC, which its durability
 * gives a stage) or that already blew up (L10's crash-site wreck): one implementation both levels register. */
export function apcDamageModel(entity: EntitySnapshot, model: import('three').Object3D): ApcDamage | undefined {
  return vehicleTraits(entity.archetype)?.armoured && (entity.vehicle?.stage !== undefined || entity.vehicle?.damage === 'exploded')
    ? new ApcDamage(model)
    : undefined;
}
