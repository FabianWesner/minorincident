import { expect, test, vi } from 'vitest';
import { PerspectiveCamera, RenderTarget, Scene } from 'three/webgpu';
import { viewProbes } from '../../../src/presentation/ViewQa';
import { SceneRenderFrame } from '../../../src/render/game/SceneRenderFrame';

test('a rear target links once while the main camera keeps drawing', async () => {
  const previous = viewProbes.figures;
  const scene = new Scene();
  const front = new PerspectiveCamera();
  const rear = new PerspectiveCamera();
  const target = new RenderTarget();
  let active: RenderTarget | null = null;
  let finish!: () => void;
  const linked = new Promise<void>(resolve => { finish = resolve; });
  const renderer = {
    info: { reset: vi.fn() },
    beginProfile: vi.fn(),
    selectedBackend: 'webgpu',
    samples: 4,
    paceGraphs: vi.fn(),
    getRenderTarget: () => active,
    setRenderTarget: (value: RenderTarget | null) => { active = value; },
    compileAsync: vi.fn(() => {
      expect(active).toBe(target);
      return linked;
    }),
    render: vi.fn((_scene: Scene, camera: PerspectiveCamera) => {
      expect(active).toBe(camera === rear ? target : null);
    }),
  };
  const host = { camera: front, scene, renderer, stats: { renderedFrames: 0 }, view: { consumeSnap: () => false }, districtScene: {}, actors: {} };
  const frame = new SceneRenderFrame(host as unknown as ConstructorParameters<typeof SceneRenderFrame>[0]);
  const draw = () => frame.draw(0, [{ dispose: vi.fn(), capture: capture => capture(rear, target) }]);
  try {
    viewProbes.figures = {} as NonNullable<typeof viewProbes.figures>;
    draw();
    draw();
    expect(renderer.compileAsync).toHaveBeenCalledExactlyOnceWith(scene, rear);
    expect(renderer.render.mock.calls.map(call => call[1])).toEqual([front, front]);
    finish();
    await linked;
    await Promise.resolve();
    draw();
    expect(renderer.render.mock.calls.map(call => call[1])).toEqual([front, front, rear, front]);
    expect(active).toBeNull();
    expect(target.samples).toBe(4);
  } finally {
    viewProbes.figures = previous;
    target.dispose();
  }
});
