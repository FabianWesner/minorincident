// The skin in the opening of the clothes that anybody may see: joined to the neck, without a jump, in a view of the resting figure with its HEAD left out, and seen from the front rather than steeply from above.
// Without this the chin hid the neck, and the tip of an open V counted as skin that the clothes cut off (office-woman). Used by layers.ts.
type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** P corners, T triangles, kind of each triangle, share of each corner that goes with head or jaw, place of the neck. `gone`: cloth points a test cuts away. Hair is left out. */
export function throat(P: V[], T: V[], kind: ('skin' | 'cloth' | 'other')[], head: (i: number) => number, neck: V, height: number, gone?: (p: V) => boolean) {
  const unit = height / 1.4, px = .0015 * unit, N = Math.round(.3 * height / px), z = new Float32Array(N * N), at = new Int32Array(N * N), bu = new Float32Array(N * N), bv = new Float32Array(N * N), cell = .002 * unit;
  const above = T.map((t, k) => kind[k] === 'skin' && t.some(i => head(i) > .5)), cutEdge = new Set<number>(); T.forEach((t, k) => { if (above[k]) t.forEach(i => cutEdge.add(i)); });
  const seed = T.map((t, k) => kind[k] === 'skin' && !above[k] && t.some(i => cutEdge.has(i))), seen = new Set<string>(), key = (p: V) => p.map(v => Math.floor(v / cell));
  for (const e of [0, .25, .5]) for (let a = 0; a < 12; a++) {
    const w = a * Math.PI / 6, d: V = [Math.sin(w) * Math.cos(e), Math.sin(e), Math.cos(w) * Math.cos(e)], n = Math.hypot(d[2], d[0]), u: V = [d[2] / n, 0, -d[0] / n], v = cross(d, u); z.fill(-1e9); at.fill(-1);
    T.forEach((t, k) => {
      if (above[k] || kind[k] === 'other') return;
      const q = t.map(i => { const w = sub(P[i], neck); return [dot(w, u) / px + N / 2, dot(w, v) / px + N / 2, dot(w, d)]; }), D = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(D) < 1e-9 || (D < 0 && kind[k] === 'skin')) return;
      const x1 = Math.min(N - 1, Math.max(q[0][0], q[1][0], q[2][0])), y1 = Math.min(N - 1, Math.max(q[0][1], q[1][1], q[2][1]));
      for (let y = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]))); y <= y1; y++) for (let x = Math.max(0, Math.ceil(Math.min(q[0][0], q[1][0], q[2][0]))); x <= x1; x++) {
        const b = ((x - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (y - q[0][1])) / D, c = ((q[1][0] - q[0][0]) * (y - q[0][1]) - (x - q[0][0]) * (q[1][1] - q[0][1])) / D, i = y * N + x; if (b < 0 || c < 0 || b + c > 1) continue;
        const far = q[0][2] * (1 - b - c) + q[1][2] * b + q[2][2] * c; if (far <= z[i] || (gone && kind[k] === 'cloth' && gone([0, 1, 2].map(e => P[t[0]][e] * (1 - b - c) + P[t[1]][e] * b + P[t[2]][e] * c) as V))) continue; (z[i] = far), (at[i] = k), (bu[i] = b), (bv[i] = c);
      }
    });
    const on = new Uint8Array(N * N), l: number[] = [], skin = (i: number) => at[i] >= 0 && kind[at[i]] === 'skin'; for (let i = 0; i < N * N; i++) if (skin(i) && seed[at[i]]) (on[i] = 1), l.push(i);
    while (l.length) {
      const i = l.pop()!, x = i % N, [p, q, r] = T[at[i]].map(c => P[c]), m = cross(sub(q, p), sub(r, p));
      if (dot(m, d) > .5 * Math.hypot(...m)) seen.add(key([0, 1, 2].map(e => p[e] * (1 - bu[i] - bv[i]) + q[e] * bu[i] + r[e] * bv[i]) as V).join());
      for (const o of [x ? i - 1 : -1, x < N - 1 ? i + 1 : -1, i - N, i + N]) if (o >= 0 && o < N * N && !on[o] && skin(o) && Math.abs(z[o] - z[i]) < .006 * unit) (on[o] = 1), l.push(o);
    }
  }
  return (p: V) => { const c = key(p); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) if (seen.has([c[0] + a, c[1] + b, c[2] + e].join())) return true; return false; };
}
