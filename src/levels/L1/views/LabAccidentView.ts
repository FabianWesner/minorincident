/**
 * The L1 lab accident as a level view: the annex windows (flicker, bowing glass, fire glow), the pressure blast on the
 * shared effects' particle pool and the opaque smoke column, driven by the story events (labAccident.ts). Built once the
 * loaded look has created the shared effects; it adds its flash to the overlay and advances on render seconds.
 */
import type { LevelView, LevelViewHost } from '../../../render/levelView';
import { LabAccidentFx } from './labAccident';
import { anchorLookup, labAccidentTargets, type DisplayWindow } from './labAccidentWindows';

export class LabAccidentView implements LevelView {
  private fx: LabAccidentFx | null = null;
  private windows: ReturnType<typeof labAccidentTargets> | null = null;
  constructor(
    private readonly host: LevelViewHost,
    private readonly display?: DisplayWindow,
  ) {}
  /** The effects exist after the loaded look; the accident subscribes to the story events before play starts. */
  private ensure(): LabAccidentFx | null {
    const vfx = this.host.vfx();
    if (this.fx || !vfx) return this.fx;
    const { view, scene, camera } = this.host;
    this.windows = labAccidentTargets(
      scene,
      s => view.shake(s),
      (x, z, w) => view.pull(x, z, w),
      this.display,
    );
    this.fx = new LabAccidentFx(this.host.world, vfx, this.windows, anchorLookup(this.host.world.systems));
    this.fx.flashReduction = this.host.flashReduction();
    this.fx.facing = camera.quaternion;
    this.fx.column.camera = camera;
    scene.add(this.fx.column);
    return this.fx;
  }
  prewarm(): void {
    this.ensure();
  }
  warm(): (() => void) | undefined {
    const fx = this.ensure();
    const unwarm = this.windows?.prewarmWindows();
    fx?.prewarm();
    return unwarm;
  }
  frame(seconds: number): void {
    const fx = this.ensure();
    if (!fx) return;
    fx.flashReduction = this.host.flashReduction();
    fx.advance(seconds);
  }
  flash(): number {
    return this.fx?.flash ?? 0;
  }
  dispose(): void {
    if (this.fx) {
      this.fx.column.removeFromParent();
      this.fx.dispose();
      this.fx = null;
    }
    // The window callbacks retain meshes and their loading closure; releasing them unpins the retired district.
    this.windows?.dispose();
    this.windows = null;
  }
}
