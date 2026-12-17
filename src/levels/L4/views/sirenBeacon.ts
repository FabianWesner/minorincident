/**
 * The town-hall siren (PO 2026-12-17: "it must have consequences, like sirene is actually ringing"): a civil-defence pole on the
 * pavement in front of the town hall with four horns and a red beacon. While the siren sounds the beacon flashes and its reflector
 * turns, and a red strobe pool lights the pavement; it goes dark when the lure ends. The wail itself is `opening.sirenAudio`.
 */
import { AdditiveBlending, DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, SphereGeometry } from 'three/webgpu';
import { DistrictDressing } from '../../../render/district/DistrictDressing';
import { Sculpt } from '../../../render/props/Sculpt';
import { footprint } from '../../../render/LightField';
import type { LevelViewHost } from '../../../render/levelView';

const steel = '#5d6a70',
  hornGrey = '#c9cfc8',
  hornMouth = '#2a3034',
  redDark = '#7a1a16';
/** Pole foot on the pavement, behind the lure's half circle (the lured bodies gather on the plaza side of the horns). */
export const sirenPole = { x: -21, z: -21.3, topY: 6.4 } as const;

function pole(low: boolean): Sculpt {
  const s = new Sculpt(low ? 6 : 10),
    top = sirenPole.topY;
  s.box(steel, [0, 0.06, 0], [0.42, 0.12, 0.42]);
  s.rod(steel, [0, 0.1, 0], [0, top, 0], 0.09, 0.07);
  // Horn cluster: four flared horns round a drum, a hood over it, the beacon socket on top.
  s.profile(
    steel,
    [0, top - 0.55, 0],
    [
      [0, 0.2, 0.2],
      [0.5, 0.2, 0.2],
    ],
  );
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4,
      dx = Math.cos(a),
      dz = Math.sin(a),
      y = top - 0.32;
    s.rod(hornGrey, [dx * 0.16, y, dz * 0.16], [dx * 0.78, y - 0.04, dz * 0.78], 0.07, 0.24);
    s.rod(hornMouth, [dx * 0.76, y - 0.04, dz * 0.76], [dx * 0.79, y - 0.04, dz * 0.79], 0.22, 0.22);
  }
  s.profile(
    steel,
    [0, top - 0.04, 0],
    [
      [0, 0.26, 0.26],
      [0.06, 0.24, 0.24],
      [0.1, 0.12, 0.12],
    ],
  );
  s.profile(
    redDark,
    [0, top + 0.06, 0],
    [
      [0, 0.1, 0.1],
      [0.14, 0.1, 0.1],
      [0.2, 0.05, 0.05],
    ],
  );
  return s;
}

export class SirenBeacon extends DistrictDressing {
  private readonly lamp: Mesh;
  private readonly beams: Mesh;
  private readonly lampMaterial = new MeshBasicNodeMaterial({ color: '#ff3a2c' });
  private readonly beamMaterial = new MeshBasicNodeMaterial({
    color: '#ff4a32',
    transparent: true,
    opacity: 0.32,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  constructor(private readonly view: LevelViewHost) {
    super(view, 'fairhaven-siren');
    this.object.name = 'Fairhaven • town-hall siren';
    const low = view.quality() === 'low',
      { x, z, topY } = sirenPole;
    this.model(pole(low), x, z, 0, true);
    this.lamp = new Mesh(new SphereGeometry(0.115, low ? 8 : 12, low ? 6 : 8, 0, Math.PI * 2, 0, Math.PI / 2), this.lampMaterial);
    this.lamp.position.set(x, topY + 0.2, z);
    this.object.add(this.lamp);
    // The turning reflector: two crossed light blades from the dome, rotated per frame while the siren sounds.
    const blade = new PlaneGeometry(2.6, 0.32);
    blade.translate(1.3, 0, 0);
    this.beams = new Mesh(blade, this.beamMaterial);
    this.beams.position.set(x, topY + 0.24, z);
    this.object.add(this.beams);
    this.update();
  }
  /** Sim-time phase of the running siren in seconds; undefined when it is silent. */
  private running(): number | undefined {
    const s = this.view.world.systems.missions?.state.l4,
      tick = this.view.world.tick;
    if (!s?.sirenAt || !s.sirenUntil || tick >= s.sirenUntil || s.descendAt) return undefined;
    return (tick - s.sirenAt) / 60;
  }
  update(): void {
    const t = this.running();
    const on = t !== undefined && Math.floor(t * 2) % 2 === 0;
    this.lamp.visible = t !== undefined;
    this.lampMaterial.color.set(on ? '#ff3a2c' : '#8c1d16');
    this.beams.visible = t !== undefined && !this.view.flashReduction();
    if (t !== undefined) this.beams.rotation.set(0, t * Math.PI * 1.6, 0);
  }
  fieldLights() {
    const field = this.view.lighting()?.field;
    if (!field?.active || this.running() === undefined) return;
    field.push(
      footprint({
        position: [sirenPole.x, sirenPole.topY, sirenPole.z + 1.2],
        type: 'point',
        color: 'light_siren_red',
        intensity: 14,
        range: 9,
        direction: [0, -1, 0],
        flicker: 'none',
        strobe: 'siren',
      }),
    );
  }
  dispose(): void {
    super.dispose();
    this.lampMaterial.dispose();
    this.beamMaterial.dispose();
  }
}
