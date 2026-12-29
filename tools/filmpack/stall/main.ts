// How long the page stands still while a figure is loaded: stall.mts opens it.
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadFigure } from '../../filmlab/figure';

/** Runs `job` and gives back how long it took and the longest time in which nothing else could run, milliseconds. */
async function watch(job: () => Promise<unknown>) {
  const { port1, port2 } = new MessageChannel(), from = performance.now();
  let last = from, longest = 0, on = true;
  const beat = () => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    if (on) port2.postMessage(0);
  };
  port1.onmessage = beat;
  beat();
  await job();
  await new Promise(r => setTimeout(r));
  on = false;
  return { took: Math.round(performance.now() - from), longest: +longest.toFixed(1) };
}
Object.assign(window, { stall: async (files: string[], threads: number) => {
  if (threads) MeshoptDecoder.useWorkers(threads);
  const out: Record<string, unknown> = {};
  for (const f of files) out[f.split('/').slice(-1)[0]] = await watch(() => loadFigure(`/file${f}`));
  return out;
} });
