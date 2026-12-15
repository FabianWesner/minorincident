import { expect, test } from 'vitest';
import { PerspectiveCamera, Scene, type RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { PostFx } from '../../../src/render/PostFx';

test('level unload restores bindings and retains depth through the last compile lane', async () => {
  let target: RenderTarget | null = null;
  const finish: (() => void)[] = [];
  const renderer = {
    _renderContexts: {},
    getRenderTarget: () => target,
    setRenderTarget: (next: RenderTarget | null) => { target = next; },
    getMRT: () => null,
    setMRT: () => {},
    getOutputBufferType: () => 1016,
    compileAsync: () => new Promise<void>(resolve => finish.push(resolve)),
  } as unknown as WebGPURenderer;
  const fx = new PostFx(renderer, new Scene(), new PerspectiveCamera(), 'low');
  const first = fx.compile(undefined, new Scene());
  const second = fx.compile(undefined, new Scene());
  fx.dispose();
  expect(target).toBeNull();
  finish[0]();
  await first;
  expect(fx.diagnostics().targets[0].disposalEvents).toBe(0);
  finish[1]();
  await second;
  expect(fx.diagnostics().targets[0].disposalEvents).toBe(1);
});
