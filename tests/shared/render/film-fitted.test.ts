import { Vector3 } from 'three/webgpu';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Fitted, fittedOf, markOf, measures, tell } from '../../../tools/filmpack/fitted';

describe('what packing works out for a film figure', () => {
  it('comes back from its file number for number', () => {
    const skeleton = {
      points: [new Float64Array([0.1, 1 / 3]), new Float32Array([0.1])],
      rind: [new Float32Array([-9, 1 / 3, 0, 2e-7]).subarray(1)],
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
  it('knows every file that takes part in measuring joints', () => {
    const seen = new Set<string>();
    const follow = (file: string): void => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, type, from] of readFileSync(file, 'utf8').matchAll(/^import (type )?[^;]*?from '(\.[^']+)'/gm))
        if (!type) follow(join(dirname(file), `${from}.ts`));
    };
    follow('tools/filmmotion/page/joints.ts');
    // `carried` only says which mesh is a load.
    const names = [...seen].map(f => basename(f, '.ts')).filter(n => n !== 'carried');
    expect(names.sort()).toEqual([...measures].sort());
  });
  it('is out of date as soon as the code that measures joints changes', () => {
    expect(markOf(['a', 'b'])).toBe(markOf(['a', 'b']));
    expect(markOf(['a', 'b'])).not.toBe(markOf(['a', 'c']));
  });
});
