/** Reports renderer failures and coordinates visibility, context and GPU device recovery. */
import type { Game } from '../Game';
import { gpuDeviceLostEvent } from '../render/Renderer';

export class RenderRecovery {
  constructor(
    private readonly game: Game,
    private readonly markAwayPaused: () => void,
    private readonly restore: () => void,
  ) {}
  readonly visibility = (): void => {
    if (document.hidden) {
      this.game.clock.pause();
      this.game.input.clear();
      this.game.world.clearInput();
      this.game.ticker.reset();
    }
  };
  readonly contextLost = (event: Event): void => {
    event.preventDefault();
    this.game.view.contextLost = true;
    this.game.view.retireLostRenderer();
    this.game.clock.pause();
    this.markAwayPaused();
    this.game.input.clear();
    this.game.world.clearInput();
  };
  /** Q-197: a lost WebGPU device froze the view for good while the sim, HUD and radar ran on. Recover like a WebGL
   * context loss: pause, retire the renderer and build a new device on the same canvas. After a second loss in one
   * session, the rebuild uses WebGL2 (a GPU process that keeps dropping WebGPU devices would loop otherwise). */
  private deviceLosses = 0;
  readonly deviceLost = (event: Event): void => {
    const detail = (event as CustomEvent<{ message?: string; reason?: string | null }>).detail;
    this.report('device-lost', new Error(`${detail?.reason ?? 'unknown'}: ${detail?.message ?? ''}`));
    if (this.game.view.contextLost) return;
    if (++this.deviceLosses >= 2) this.game.params.set('renderer', 'webgl');
    this.contextLost(event);
    this.restore();
  };
  /** Uncaptured GPU errors drop that frame's whole command buffer. Repeating every frame for 2 s is a stuck view:
   * rebuild the renderer as after a device loss. Isolated errors are only reported. */
  private gpuErrors = { first: 0, count: 0, frames: 0 };
  readonly gpuError = (event: Event): void => {
    const detail = (event as CustomEvent<{ type?: string; message?: string }>).detail;
    const now = performance.now(),
      errors = this.gpuErrors;
    if (now - errors.first > 2000) {
      errors.first = now;
      errors.count = 0;
      errors.frames = this.game.view.renderedFrames;
    }
    this.report('gpu-error', new Error(`${detail?.type ?? 'GPUError'}: ${detail?.message ?? ''}`));
    if (++errors.count >= 60 && this.game.view.renderedFrames - errors.frames >= 60 && !this.game.view.contextLost) {
      errors.first = 0;
      this.deviceLost(new CustomEvent(gpuDeviceLostEvent, { detail: { reason: 'stuck', message: detail?.message } }));
    }
  };
  private readonly reportedRenderErrors = new Set<string>();
  /** Render failures are logged once per kind and message and counted in telemetry; the frame loop always goes on. */
  report(kind: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error),
      key = `${kind}:${message}`;
    if (this.reportedRenderErrors.has(key) || this.reportedRenderErrors.size > 50) return;
    this.reportedRenderErrors.add(key);
    // A lost device is recovered below (a warning); anything else is a real render bug.
    if (kind === 'device-lost') console.warn(`Render ${kind}, rebuilding the renderer:`, error);
    else console.error(`Render ${kind}:`, error);
    this.game.telemetry?.renderError(kind, message);
  }
}
