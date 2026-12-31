/** The station's street gate: two barred leaves, plated to the chest. They lean and rattle under the crowd, then fall into the yard. */
import { Group, Mesh } from 'three/webgpu';
import { footprint } from '../../../render/LightField';
import { palette } from '../../../data/palette';
import { Sculpt } from '../../../render/props/Sculpt';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { l3 } from '../data';
import { gateShut, streetGate } from '../collapse/gate';

const leafWidth = streetGate.halfZ;
const height = streetGate.halfY * 2;
/** How far the full crowd bends the leaves, and the second one's delay when they go. */
const bend = 0.17,
  delayS = 0.16,
  fallS = 0.55,
  flat = Math.PI / 2 - 0.02;

function leaf(low: boolean): Sculpt {
  const s = new Sculpt(low ? 5 : 8),
    { silver, navySeam, picketWhite, stopRed } = { ...palette, silver: '#8d96a6', stopRed: '#b3362c' },
    half = leafWidth / 2 - 0.04;
  for (const z of [-half, 0, half]) s.box(silver, [0, height / 2, z], [0.09, height, 0.09]);
  for (const y of [0.12, 1.16, height - 0.05]) s.box(silver, [0, y, 0], [0.07, 0.07, half * 2]);
  const bars = low ? 12 : 20;
  for (let i = 1; i < bars; i++) s.box(silver, [0, 1.52, (i / bars - 0.5) * half * 2], [0.028, 0.72, 0.028]);
  s.box(navySeam, [0, 0.64, 0], [0.05, 0.98, half * 2 - 0.1]);
  // Reflective boards on both faces.
  const boards = 8,
    step = (half * 2 - 0.3) / boards;
  for (const x of [-0.036, 0.036])
    for (let i = 0; i < boards; i++) s.box(i % 2 ? stopRed : picketWhite, [x, 0.78, (i - (boards - 1) / 2) * step], [0.024, 0.26, step]);
  return s;
}

/** The floodlight over the gate: the crowd outside and the police line read as two sides. */
const flood = footprint({
  position: [streetGate.x + 1, 4.2, 0],
  type: 'point',
  color: 'light_led_white',
  intensity: 60,
  range: 9,
  direction: [0, -1, 0],
  flicker: 'none',
});

export class StreetGate implements LevelView {
  readonly object = new Group();
  private readonly leaves: Mesh[] = [];
  private pressure = 0;
  private lastTick = 0;
  private shut = false;
  constructor(private readonly host: LevelViewHost) {
    this.object.name = 'street-gate';
    const geometry = leaf(host.quality() === 'low').geometry(),
      material = host.materials!.fromVertexColors('street-gate', false);
    for (const side of [-1, 1]) {
      const mesh = new Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.position.set(streetGate.x, 0.03, (side * leafWidth) / 2);
      this.leaves.push(mesh);
      this.object.add(mesh);
    }
  }
  update(): void {
    const { world } = this.host,
      s = world.systems.missions?.state.l3;
    if (!s) return;
    const seconds = Math.max(0, Math.min(0.1, (world.tick - this.lastTick) / 60)),
      time = world.tick / 60;
    this.lastTick = world.tick;
    const shut = gateShut(s);
    if (this.shut && !shut && world.tick - (s.gateBurstAt ?? 0) < 30) this.host.view.shake(this.host.flashReduction() ? 0.04 : 0.16);
    this.shut = shut;
    if (shut) this.pressure += (this.crowd() - this.pressure) * (1 - Math.exp(-3 * seconds));
    for (const [i, mesh] of this.leaves.entries()) {
      const rattle = Math.sin(time * 23 + i * 2.1) * Math.sin(time * 7.3 + i) * 0.03;
      const held = this.pressure * (bend + rattle);
      // Without the tick it went (a save from the retreat) it lies there.
      const since = shut ? 0 : s.gateBurstAt ? Math.max(0, (world.tick - s.gateBurstAt) / 60 - i * delayS) : Infinity;
      const fall = Math.min(1, since / fallS),
        settle = since > fallS && since < fallS + 0.35 ? 0.07 * Math.sin(((since - fallS) / 0.35) * Math.PI) : 0;
      mesh.rotation.z = held + (flat - held) * fall * fall - settle;
    }
  }
  fieldLights() {
    return flood;
  }
  /** 0 to 1: the living crowd leaning on the gate. */
  private crowd(): number {
    let n = 0;
    for (const { health, transform: at } of this.host.world.systems.infected?.active ?? [])
      if (health.current > 0 && at.x > streetGate.x && at.x < streetGate.x + 1.6 && Math.abs(at.z) < leafWidth) n++;
    return Math.min(1, n / (l3.attack.gate.crowd * 0.6));
  }
  dispose(): void {
    this.leaves[0].geometry.dispose();
  }
}
