import { HalfFloatType, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, RenderTarget } from 'three/webgpu';
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import type { RoadLens } from './driver';

const panelAspect = 3.8;
const pixels = 380;
const rearFov = 34;
const tailOffset = 3.2;
const mountingHeight = 1.86;
const tilt = 0.18;
const refreshTicks = 3;

/** Screen space is shared by the glass cutout and the HUD bezel. */
export function mirrorBounds(width: number, height: number) {
  const portrait = height > width;
  const w = Math.min(width * (portrait ? 0.38 : 0.22), height * 0.36);
  return { w, h: w / panelAspect, x: width * (portrait ? 0.5 : 0.356), y: height * (portrait ? 0.288 : 0.071) };
}

/** A physical, reversed feed. Draw the existing scene at 20 Hz. Hide the
 * monitor for its own pass so the texture is never read while attached. */
export class RearView implements LevelView {
  private readonly rear = new PerspectiveCamera(rearFov, panelAspect, 0.18, 82);
  private readonly target = new RenderTarget(pixels, pixels / panelAspect, { type: HalfFloatType, stencilBuffer: true });
  private readonly screen = new MeshBasicNodeMaterial({
    map: this.target.texture,
    fog: false,
    depthWrite: false,
    depthTest: false,
    transparent: true,
  });
  readonly object = new Mesh(new PlaneGeometry(1, 1), this.screen);
  private lastTick = -Infinity;

  constructor(
    private readonly host: LevelViewHost,
    private readonly lens: RoadLens,
  ) {
    this.object.visible = false;
    this.object.frustumCulled = false;
    this.object.renderOrder = 10000;
    this.target.texture.repeat.set(-1, -1);
    this.target.texture.offset.set(1, 1);
  }
  capture(draw: Parameters<NonNullable<LevelView['capture']>>[0]) {
    const { camera, view, world } = this.host;
    const screen = this.object;
    screen.visible = false;
    if (view.playLens !== this.lens || this.lens.mode !== 'cab') {
      this.lastTick = -Infinity;
      return;
    }
    const { w, h, x, y } = mirrorBounds(innerWidth, innerHeight);
    const depth = camera.near * 2;
    const span = 2 * depth * Math.tan((camera.getEffectiveFOV() * Math.PI) / 360);
    const unit = span / innerHeight;
    screen.scale.set(w * unit, h * unit, 1);
    screen.quaternion.copy(camera.quaternion);
    screen.position
      .set((x - innerWidth / 2) * unit, (innerHeight / 2 - y) * unit, -depth)
      .applyQuaternion(camera.quaternion)
      .add(camera.position);
    if (world.tick < this.lastTick || world.tick - this.lastTick >= refreshTicks) {
      this.rear.position.subVectors(this.lens.position, this.lens.target).setY(0).normalize();
      const direction = this.rear.position;
      this.rear.rotation.set(-tilt, Math.atan2(-direction.x, -direction.z), 0, 'YXZ');
      this.rear.position.multiplyScalar(tailOffset).add(this.lens.origin);
      this.rear.position.y += mountingHeight;
      // Forward-view beams and particles sample the driver's depth buffer.
      // Keep them out of the monitor pass, including its depth attachment.
      const effects = this.host.vfx(),
        lamps = this.host.lighting()?.practicalEffects;
      const showEffects = effects?.visible,
        showLamps = lamps?.visible;
      try {
        if (effects) effects.visible = false;
        if (lamps) lamps.visible = false;
        draw(this.rear, this.target);
      } finally {
        if (effects) effects.visible = !!showEffects;
        if (lamps) lamps.visible = !!showLamps;
      }
      this.lastTick = world.tick;
    }
    screen.visible = true;
  }
  captureTarget() {
    return { camera: this.rear, target: this.target };
  }
  dispose() {
    this.target.dispose();
    this.screen.dispose();
    this.object.geometry.dispose();
  }
}
