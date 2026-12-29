// Tries sharp.ts on made-up devices, without a browser: npx tsx tools/filmmotion/play/sharp-test.ts
import { Sharp } from './sharp';
let bad = 0;
const check = (ok: boolean, text: string) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + text); };
/** `cost`: milliseconds a frame takes for so many pixels at so many seconds. Frames come at a 60 Hz screen's beat. */
function run(seconds: number, size: number, cost: (pixels: number, t: number) => number, hz = 60) {
  const s = new Sharp(), beat = 1000 / hz, steps: [number, number][] = [];
  let slow = 0;
  for (let now = 0; now < seconds * 1000; ) {
    const need = cost(Math.min(s.most, size), now / 1000), took = beat * Math.max(1, need / beat - 0.05);
    if (took > 1000 / 55) slow += took;
    now += took;
    if (s.frame(now, false, size)) steps.push([Math.round(now / 1000), s.most]);
  }
  return { s, steps, slow: slow / 1000, mb: (n: number) => (n / 1e6).toFixed(2), path: steps.map(([t, p]) => `${t}s ${(p / 1e6).toFixed(2)}`).join(', ') };
}
const size = 3.4e6;
{
  const r = run(120, size, () => 9);
  check(!r.steps.length, 'fast device: nothing changes');
}
{
  const r = run(120, size, (_p, t) => (t > 20 && t < 24 ? 45 : 9)), jump = Math.max(...r.steps.slice(1).map(([, p], i) => p / r.steps[i][1]));
  check(r.s.most === size && r.steps[0][1] < size * 0.6, `one stutter of 4 s: drops and gets back to full. ${r.path}`);
  check(jump <= 1.151, `never up by more than 15 % at once (${jump.toFixed(2)})`);
}
{
  // Too slow for the full picture: 30 ms at full, in proportion below.
  const r = run(1800, size, p => (30 * p) / size), last = r.steps.at(-1)!;
  check(r.s.most < size * 0.6 && r.s.settled, `too slow a device: stays low, for ever after ${last[0]} s. ${r.path}`);
  check(r.slow < 15 && r.steps.length < 14, `and pays ${r.slow.toFixed(1)} s of slow frames in half an hour, ${r.steps.length} changes`);
}
{
  const r = run(1800, size, () => 40);
  check(r.s.most === 6e5 && r.steps.length <= 6, `slow for reasons that pixels do not change: smallest picture, no going up and down. ${r.path}`);
}
{
  const r = run(1800, size, (_p, t) => (t % 60 < 4 && t > 30 ? 45 : 9));
  check(r.steps.at(-1)![0] < 400 && r.steps.length < 40, `a stutter every minute: stops going up and down after ${r.steps.at(-1)![0]} s, ${r.steps.length} changes`);
}
{
  const r = run(300, size, () => 23.5);
  check(!r.steps.length, 'a steady 43 to 45 frames: no change');
}
{
  const r = run(300, 3.4e6, p => (12 * p) / size, 120);
  check(!r.steps.length, 'a screen of 120 Hz: nothing changes');
}
console.log(bad ? `${bad} FAILED` : 'all well');
process.exitCode = bad ? 1 : 0;
