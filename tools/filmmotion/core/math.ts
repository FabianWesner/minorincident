// Vectors and quaternions (x y z w) in plain arrays. `out` comes first and may be one of the inputs.
export type Vec = number[] | Float64Array;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 at `a`, 1 at `b`, with soft ends; `a` may be larger than `b`. */
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** Share of the way covered in dt by something that follows at `rate` per second. */
export const follow = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function qset(o: Vec, x: number, y: number, z: number, w: number) {
  o[0] = x; o[1] = y; o[2] = z; o[3] = w;
  return o;
}
export function qmul(o: Vec, a: Vec, b: Vec) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return qset(o, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz);
}
/** inverse(a) * b */
export function qrel(o: Vec, a: Vec, b: Vec) {
  const ax = -a[0], ay = -a[1], az = -a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return qset(o, aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz);
}
export const qconj = (o: Vec, a: Vec) => qset(o, -a[0], -a[1], -a[2], a[3]);
export function qnorm(o: Vec) {
  const l = 1 / Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]);
  return qset(o, o[0] * l, o[1] * l, o[2] * l, o[3] * l);
}
export function qrot(o: Vec, q: Vec, v: Vec) {
  const x = v[0], y = v[1], z = v[2], qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + qy * tz - qz * ty;
  o[1] = y + qw * ty + qz * tx - qx * tz;
  o[2] = z + qw * tz + qx * ty - qy * tx;
  return o;
}
export const qaxis = (o: Vec, x: number, y: number, z: number, a: number) => {
  const s = Math.sin(a / 2);
  return qset(o, x * s, y * s, z * s, Math.cos(a / 2));
};
const e1 = [0, 0, 0, 1], e2 = [0, 0, 0, 1];
/** Turn (Y), then lean forward (X), then lean to the figure's right (Z). */
export function qeuler(o: Vec, yaw: number, pitch: number, roll: number) {
  qmul(e1, qaxis(e1, 0, 1, 0, yaw), qaxis(e2, 1, 0, 0, pitch));
  return qmul(o, e1, qaxis(e2, 0, 0, 1, roll));
}
/** Shortest turn that brings direction a to direction b (unit vectors). */
export function qbetween(o: Vec, a: Vec, b: Vec) {
  const w = 1 + a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (w < 1e-6) return Math.abs(a[0]) < 0.9 ? qnorm(qset(o, 0, a[2], -a[1], 0)) : qnorm(qset(o, -a[2], 0, a[0], 0));
  return qnorm(qset(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], w));
}
export function qslerp(o: Vec, a: Vec, b: Vec, t: number) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
  if (d < 0) { d = -d; s = -1; }
  let u = 1 - t, v = t;
  if (d < 0.9995) {
    const h = Math.acos(d), k = 1 / Math.sin(h);
    u = Math.sin(u * h) * k;
    v = Math.sin(v * h) * k;
  }
  v *= s;
  return qnorm(qset(o, a[0] * u + b[0] * v, a[1] * u + b[1] * v, a[2] * u + b[2] * v, a[3] * u + b[3] * v));
}
/** Rotation as axis times angle. */
export function qlog(o: Vec, q: Vec) {
  const s = q[3] < 0 ? -1 : 1, l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]);
  const k = l < 1e-7 ? 2 * s : (2 * Math.atan2(l, q[3] * s) * s) / l;
  o[0] = q[0] * k; o[1] = q[1] * k; o[2] = q[2] * k;
  return o;
}
export function qexp(o: Vec, x: number, y: number, z: number) {
  const a = Math.sqrt(x * x + y * y + z * z), k = a < 1e-7 ? 0.5 : Math.sin(a / 2) / a;
  return qset(o, x * k, y * k, z * k, Math.cos(a / 2));
}
/** From an orthonormal basis given as three columns. */
export function qbasis(o: Vec, x: Vec, y: Vec, z: Vec) {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return qset(o, (y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4);
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return qset(o, s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s);
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return qset(o, (y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s);
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return qset(o, (z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s);
}
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vec) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export function unit(o: Vec) {
  const l = len(o) || 1;
  o[0] /= l; o[1] /= l; o[2] /= l;
  return o;
}
export function cross(o: Vec, a: Vec, b: Vec) {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  o[0] = x; o[1] = y; o[2] = z;
  return o;
}
/** Smooth number between -1 and 1 that wanders with time, same for the same seed. */
export const wander = (t: number, seed: number) =>
  0.5 * Math.sin(t * 1.13 + seed * 5.1) + 0.3 * Math.sin(t * 2.31 + seed * 9.7) + 0.2 * Math.sin(t * 3.77 + seed * 2.3);
/** A damped spring on one number, exact enough for any dt we use: s = [value, speed]. */
export function spring(s: number[], to: number, hz: number, damping: number, dt: number) {
  const w = 2 * Math.PI * hz;
  s[1] = (s[1] + dt * w * w * (to - s[0])) / (1 + 2 * damping * w * dt + w * w * dt * dt);
  s[0] += s[1] * dt;
  return s[0];
}
/** No longer than `most`, whichever way it points: a limit on each axis would be another one in another heading. */
export function atMost(v: Vec, most: number) {
  const l = Math.hypot(...v);
  if (l > most) for (let k = 0; k < v.length; k++) v[k] *= most / l;
  return v;
}
