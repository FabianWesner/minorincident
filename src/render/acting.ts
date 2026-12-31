import type { Acting } from './shots';

/** A part over time: from key to key as softly as people move. A name missing in one key is 0 there. */
export function part(t: number, keys: readonly (readonly [number, Acting])[]): Acting {
  const next = keys.findIndex(([at]) => at > t),
    [from, a] = keys[next < 0 ? keys.length - 1 : Math.max(0, next - 1)],
    [to, b] = keys[next < 0 ? keys.length - 1 : next],
    u = to > from ? Math.max(0, (t - from) / (to - from)) : 1,
    k = u * u * (3 - 2 * u),
    out: Acting = {};
  for (const [, key] of keys)
    for (const name in key) {
      const n = name as keyof Acting;
      out[n] = (a[n] ?? 0) * (1 - k) + (b[n] ?? 0) * k;
    }
  return out;
}
