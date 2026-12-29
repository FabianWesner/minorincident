import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { basinHeight } from './basins';
import { palette } from '../../../data/palette';
import { arenaBoss } from '../actorState';
import { Color, DoubleSide, Group, InstancedMesh, Matrix4, MeshBasicNodeMaterial, RingGeometry, Vector3 } from 'three/webgpu';
import { l8FlamingoLanding, l8FlamingoLandingCount } from '../data/bosses';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l8Of } from '../access';

// The landing ring lies on the painted bank. Keep the centre transparent
// for feet, and leave gaps so the expanding ripple reads over sand as well.
const rippleRadiusM = 0.46;
const rippleLiftM = 0.021;
function ripple() {
  const segments = 8,
    span = (Math.PI * 2) / segments;
  const rings = [new RingGeometry(0.361, 0.443, 36)];
  for (let i = 0; i < segments; i++) rings.push(new RingGeometry(0.681, 0.756, 7, 1, span * i, span * 0.788));
  const result = mergeGeometries(rings);
  for (const band of rings) band.dispose();
  return result;
}

/** The flock destinations stay authored in the sim; this is only their fight telegraph. */
export class L8FlamingoLandings extends Group {
  private readonly geometry = ripple();
  private readonly material = new MeshBasicNodeMaterial({
    color: palette.picketWhite,
    side: DoubleSide,
    transparent: true,
    opacity: 0.73,
    depthWrite: false,
  });
  private readonly pads = new InstancedMesh(this.geometry, this.material, l8FlamingoLandingCount);
  private readonly pose = new Matrix4();
  private readonly padScale = new Vector3();
  private readonly dim = new Color(palette.apronSage);
  private readonly bright = new Color(palette.mustardLight);
  constructor(world: SimWorld) {
    super();
    for (let slot = 0; slot < l8FlamingoLandingCount; slot++) {
      const at = l8FlamingoLanding(slot);
      this.pose.makeRotationX(-Math.PI / 2);
      this.pose.setPosition(at.x, Math.max(basinHeight, world.systems.districts?.groundHeight(at.x, at.z) ?? 0) + rippleLiftM, at.z);
      this.pads.setMatrixAt(slot, this.pose);
      this.pads.setColorAt(slot, this.dim);
    }
    this.add(this.pads);
  }
  update(world: SimWorld): void {
    const arena = l8Of(world.systems.missions)?.state.arenas.find(row => row.id === 'flamingo');
    const active = !!arena && (arena.phase === 1 || arena.phase === 2);
    this.visible = active;
    if (!active || !arena) return;
    const scaleBySlot = new Map<number, number>();
    for (const id of arena.ids) {
      const entity = world.entities.get(id),
        boss = arenaBoss(entity),
        attack = entity?.infected?.specialAttack;
      if (!boss || attack?.move !== 'flamingo.dive' || attack.stage !== 'telegraph') continue;
      const span = Math.max(1, attack.activeTick - attack.startTick);
      const fade = Math.max(0, Math.min(1, (world.tick - attack.startTick) / span));
      scaleBySlot.set(boss.slot, 0.35 + 0.65 * fade);
    }
    for (let slot = 0; slot < l8FlamingoLandingCount; slot++) {
      const scale = scaleBySlot.get(slot) ?? 0;
      const at = l8FlamingoLanding(slot);
      this.pose.makeRotationX(-Math.PI / 2);
      this.padScale.setScalar(rippleRadiusM * (scale || 1));
      this.pose.scale(this.padScale);
      this.pose.setPosition(at.x, Math.max(basinHeight, world.systems.districts?.groundHeight(at.x, at.z) ?? 0) + rippleLiftM, at.z);
      this.pads.setMatrixAt(slot, this.pose);
      this.pads.setColorAt(slot, scale ? this.bright : this.dim);
    }
    this.pads.instanceMatrix.needsUpdate = true;
    if (this.pads.instanceColor) this.pads.instanceColor.needsUpdate = true;
  }
  dispose(): void {
    this.pads.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
