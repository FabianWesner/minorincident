import { expect, test, vi } from 'vitest';
import { PerspectiveCamera, Scene, type Node, type Vector2, type WebGPURenderer } from 'three/webgpu';
import { Clock } from '../../../src/core/Clock';
import { GameView } from '../../../src/render/GameView';
import { PlayClock } from '../../../src/render/game/PlayClock';
import { PostFx } from '../../../src/render/PostFx';

/** Shares of a step that the pictures of `hz` pictures a second are drawn at. */
function drawn(hz: number, seconds: number, advances: (step: number) => boolean) {
  const clock = new Clock(), played = new PlayClock(), shares: number[] = [];
  let tick = 1, step = 0;
  for (let n = 0; n < hz * seconds; n++) {
    clock.advance(1 / hz, () => {
      if (advances(step++)) tick++;
      played.step(tick);
    });
    shares.push(played.blend(clock.alpha));
  }
  return { shares, clock };
}

test('a world held by a briefing is drawn where it is, at any picture rate', () => {
  for (const hz of [50, 60, 75, 90, 120, 144]) expect(new Set(drawn(hz, 3, () => false).shares)).toEqual(new Set([1]));
});

test('a world that moves is drawn between its two last ticks, and again after a pause in the story', () => {
  const { shares } = drawn(144, 3, step => step < 40 || step > 90);
  expect(new Set(shares.slice(12, 80)).size).toBeGreaterThan(5);
  expect(new Set(shares.slice(110, 200))).toEqual(new Set([1]));
  expect(new Set(shares.slice(240)).size).toBeGreaterThan(5);
});

test('the views get the held share and the camera the one of the clock', () => {
  const seen: number[] = [], lens: number[] = [], world = { tick: 1, systems: {}, entities: new Map() };
  const view = Object.assign(Object.create(GameView.prototype) as GameView, {
    played: new PlayClock(), world, missionHidden: true, renderFrame: {}, cameraFrame: { advance: vi.fn(), snap: false }, renderer: {},
    districtScene: {}, actors: {}, revealState: { subject: {} }, renderFailure: vi.fn(), scene: {}, camera: {},
    levelScene: { list: [{ stage: 'early', update: (share: number) => seen.push(share) }] },
    view: { present: (share: number) => lens.push(share) },
  });
  Object.assign(view, { renderer: { render: vi.fn() } });
  for (const share of [0.2, 0.7]) { view.advance(1 / 60); view.update(share); }
  world.tick++; view.advance(1 / 60); view.update(0.3);
  expect(seen).toEqual([1, 1, 0.3]);
  expect(lens).toEqual([0.2, 0.7, 0.3]);
});

test('no pattern fixed to the screen reaches the picture without being averaged', () => {
  const renderer = { getDrawingBufferSize: (size: Vector2) => size.set(1280, 720) } as unknown as WebGPURenderer;
  const fx = new PostFx(renderer, new Scene(), new PerspectiveCamera(), 'high', undefined, false, 12);
  const todo: Node[] = [fx.pipeline.outputNode], seen = new Set<Node>(), found = { averaged: 0, bare: 0 };
  for (let node = todo.pop(); node; node = todo.pop()) {
    if (seen.has(node)) continue;
    seen.add(node);
    const kind = node as Node & { isRTTNode?: boolean; node?: Node; scope?: string };
    if (node.type === 'ScreenNode' && kind.scope === 'coordinate') found.bare++;
    // What a target of its own holds is read back by the average (surfaceLight.ts).
    if (kind.isRTTNode) found.averaged++;
    for (const child of node.getChildren()) if (!(kind.isRTTNode && child === kind.node)) todo.push(child);
  }
  expect(seen.size).toBeGreaterThan(200);
  expect(found.averaged).toBeGreaterThan(0);
  expect(found.bare).toBe(0);
});
