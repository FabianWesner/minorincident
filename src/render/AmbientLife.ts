// GPU-only environmental motion, following Bruno's shared Wind.js phase pattern (MIT).
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Vector2,
  Vector4,
  type Node,
} from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, mix, cos, fract, positionGeometry, positionView, positionViewDirection, sin, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import { airborne, tumble } from './vfx/windDebris';
import { Rng } from '../core/Rng';
import { worldLook } from '../data/worldLook';
import type { Materials } from './Materials';
import type { TimeOfDayPreset } from '../data/timeOfDay';
import type { PlacedLight } from '../data/placedLights';

/** One local field: drifting leaves/petals, warm dust and a small flock. No per-particle CPU updates. */
export class AmbientLife extends Group {
  readonly focus = uniform(new Vector2());
  private readonly meshes: Mesh[] = [];
  constructor(materials: Materials, counts: NonNullable<TimeOfDayPreset['ambient']> = { leaf: 100, dust: 100, bird: 3 }) {
    super();
    this.name = 'ambient-gpu-life';
    const rng = new Rng(14, 'morning-air');
    for (const kind of ['leaf', 'dust', 'bird'] as const) {
      const positions: number[] = [],
        offsets: number[] = [],
        colors: number[] = [],
        petals: number[] = [];
      const count = counts[kind];
      const folded = kind === 'leaf';
      if (!count) continue;
      for (let i = 0; i < count; i++) {
        const offset = [rng.next() * 25, rng.next() * Math.PI * 2, rng.next() * 25];
        // Atmosphere 2: sized to read at the default zoom (~3-5 px at 960x540), not only close in.
        const size = kind === 'bird' ? 0.23 : kind === 'leaf' ? 0.06 + rng.next() * 0.06 : 0.05 + rng.next() * 0.03;
        const c = new Color(kind === 'leaf' && i % 3 === 0 ? worldLook.petal : worldLook[kind]);
        const r = size * (kind === 'leaf' ? 0.68 : 0.28);
        const vertices =
          kind === 'bird'
            ? [-size, 0, 0, 0, 0.06, 0.1, 0, 0, 0, 0, 0, 0, 0, 0.06, 0.1, size, 0, 0]
            : folded
              ? airborne(r * 1.12, i % 3 === 0)
              : [-r, 0, 0, 0, r * 0.52, r * 0.44, r, 0, 0, -r, 0, 0, r, 0, 0, 0, -r * 0.58, r * 0.22];
        positions.push(...vertices);
        for (let v = 0; v < vertices.length / 3; v++) {
          offsets.push(...offset);
          if (folded) {
            const shade = v % 3 === 0 ? 0.63 : 1.047 + 0.16 * Math.cos(i * 2.4);
            colors.push(1.11 * shade, shade, 0.951 * shade);
          } else colors.push(...c.toArray());
          petals.push(kind === 'leaf' && i % 3 === 0 ? 1 : 0);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('_drift', new Float32BufferAttribute(offsets, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      geometry.setAttribute('_petal', new Float32BufferAttribute(petals, 1));
      const material = new MeshBasicNodeMaterial({ side: DoubleSide });
      const petal = attribute('_petal', 'float');
      // `glow` lifts dust into HDR so embers/fireflies/motes catch the existing bloom at night (unlit basic material).
      const glow = kind === 'dust' ? (counts.glow ?? 1) : 1;
      const tone = mix(materials.look.nodes[kind], materials.look.nodes.petal, petal).mul(glow);
      material.colorNode = folded ? tone.mul(attribute('color', 'vec3')) : tone;
      if (kind === 'dust' && counts.beamDust) {
        const d = positionView.length();
        const focus = positionViewDirection.z.smoothstep(0.948, 0.995);
        const shaft = focus.mul(materials.headlampOn).mul(d.smoothstep(14, 4));
        material.colorNode = tone.mul(shaft.mul(1.7).add(0.08)).mul(d.smoothstep(0.7, 2.5));
      }
      const seed = attribute('_drift', 'vec3'),
        t = materials.wind;
      // World trajectories only recycle by a whole field width at the perimeter.
      // Camera movement must never translate the leaves already in view.
      const wrap = (world: Node<'float'>, focus: Node<'float'>) => world.add(focus.sub(world).add(12.5).div(25).floor().mul(25));
      const x = wrap(seed.x.add(t.mul(kind === 'bird' ? 1.6 : 0.22)), this.focus.x);
      const z = wrap(seed.z.add(t.mul(0.12)), this.focus.y);
      // `rise`: dust climbs 0..6 m and wraps (embers above fires), otherwise it hovers.
      const y =
        kind === 'bird'
          ? sin(t.mul(0.3).add(seed.y)).mul(0.5).add(4.5)
          : kind === 'dust' && counts.rise
            ? fract(seed.y.mul(0.159).add(t.mul(0.06)))
                .mul(6)
                .add(0.2)
            : sin(t.mul(0.5).add(seed.y))
                .mul(0.6)
                .add(kind === 'dust' ? 1.2 : 0.9);
      const flutter = sin(t.mul(kind === 'bird' ? 8 : 2).add(seed.y));
      const centre = vec3(x, y, z);
      // Right before the eye a leaf is a brown lump that hangs in the picture, and a grain of dust a flat triangle.
      let share = kind === 'bird' ? float(1) : cameraPosition.distance(centre).smoothstep(0.9, 2.2);
      if (kind === 'dust' && counts.beamDust) {
        // What the lamp does not reach is not there: unlit it was a black chip against the floor.
        const seen = cameraViewMatrix.mul(vec4(centre, 1)).xyz;
        share = share.mul(seen.normalize().z.negate().smoothstep(0.95, 0.975)).mul(materials.headlampOn).mul(seen.length().smoothstep(14, 11));
      }
      material.positionNode = centre.add(
        (folded
          ? tumble(t, seed)
          : vec3(
              positionGeometry.x.mul(cos(t.add(seed.y))),
              positionGeometry.y.add(positionGeometry.x.abs().mul(flutter)),
              positionGeometry.z,
            )
        ).mul(share),
      );
      const mesh = new Mesh(geometry, material);
      if (folded) mesh.userData.lowVertices = 15 * (positions.length / (3 * count));
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.add(mesh);
    }
  }
  setQuality(low: boolean): void {
    for (const mesh of this.meshes)
      mesh.geometry.setDrawRange(
        0,
        low ? Math.min(mesh.userData.lowVertices ?? 90, mesh.geometry.getAttribute('position').count) : Infinity,
      );
  }
  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
    }
    this.clear();
  }
}

/** Twenty-four tiny moths at at most six powered lamps. Orbiting happens on the GPU;
 * low tier omits the draw and power-off clears the associated swarm immediately. */
export class LampInsects extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  private readonly positions = Array.from({ length: 6 }, () => new Vector4(0, -100, 0, 0));
  private readonly anchors = uniformArray<'vec4'>(this.positions, 'vec4');
  private readonly clock = uniform(0);
  constructor() {
    const geometry = new BufferGeometry(),
      positions: number[] = [],
      indices: number[] = [];
    for (let i = 0; i < 24; i++) {
      positions.push(-0.025, 0, 0, 0.025, 0, 0, 0, 0.025, 0.02);
      indices.push(i, i, i);
    }
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('_insect', new Float32BufferAttribute(indices, 1));
    const material = new MeshBasicNodeMaterial({ color: '#b6a37c', side: DoubleSide, transparent: true, depthWrite: false });
    super(geometry, material);
    const seed = attribute('_insect', 'float'),
      anchor = this.anchors.element(seed.div(4).floor());
    const phase = this.clock.mul(1.6).add(seed.mul(2.4));
    material.positionNode = positionGeometry
      .add(anchor.xyz)
      .add(vec3(sin(phase).mul(0.35), sin(phase.mul(1.7)).mul(0.18), cos(phase.mul(0.9)).mul(0.3)));
    material.opacityNode = anchor.w.mul(0.65);
    this.name = 'lamp-insects';
    this.frustumCulled = false;
    this.visible = false;
  }
  update(lights: readonly PlacedLight[], seconds: number, enabled: boolean): void {
    this.clock.value = seconds;
    let count = 0;
    if (enabled)
      for (const light of lights) {
        if (!light.assetId.includes('lamp') || light.position[1] - light.ground < 2) continue;
        this.positions[count++].set(light.position[0], light.position[1] - 0.35, light.position[2], 1);
        if (count === 6) break;
      }
    for (let i = count; i < 6; i++) this.positions[i].set(0, -100, 0, 0);
    this.visible = count > 0;
    this.geometry.setDrawRange(0, count * 4 * 3);
  }
  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
