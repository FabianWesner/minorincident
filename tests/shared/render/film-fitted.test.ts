import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { type Fitted, fittedOf, markOf, tell } from '../../../tools/filmpack/fitted';

describe('what packing works out for a film figure', () => {
  it('comes back from its file number for number', () => {
    const skeleton = {
      points: [new Float64Array([0.1, 1 / 3]), new Float32Array([0.1])],
      bare: [undefined, { move: [1], turn: [2] }],
    } as unknown as Fitted['skeleton'];
    const facts: Fitted = {
      height: 1.7000000476837158,
      lowest: 0,
      eyes: [{ centre: new Vector3(0.03, 1.6, 0.1), radius: 0.012 } as Fitted['eyes'][number]],
      lids: [undefined, new Vector3(1 / 3, 2, 3)],
      skeleton,
      kg: 80,
      mark: 'a',
    };
    const file: { scene: number; scenes: { extras?: Record<string, unknown> }[] } = { scene: 0, scenes: [{}] };
    tell(file, facts);
    const userData = JSON.parse(JSON.stringify(file.scenes[0].extras)) as Record<string, unknown>;
    expect(fittedOf({ userData })).toStrictEqual(facts);
    // It is read once, and nothing of the text stays in memory.
    expect(fittedOf({ userData })).toBeUndefined();
  });
  it('is out of date as soon as the code that measures joints changes', () => {
    expect(markOf(['a', 'b'])).toBe(markOf(['a', 'b']));
    expect(markOf(['a', 'b'])).not.toBe(markOf(['a', 'c']));
  });
});
