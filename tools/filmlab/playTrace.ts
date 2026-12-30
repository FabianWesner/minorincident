import type { CDPSession } from '@playwright/test';

type Event = {
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  name: string;
  args?: { name?: string; data?: { functionName?: string; timeout?: number } };
};

// Long Animation Frames leaves GPU presentation and much worker time unattributed.
// Use the same user timing mark on both clocks. Durations overlap, never add them.
export async function playTrace(cdp: CDPSession) {
  const events: Event[] = [];
  const collect = ({ value }: { value: unknown[] }) => {
    for (const item of value) {
      const e = item as Event;
      if ((e.dur ?? 0) > 3000 || ['thread_name', 'walk', 'TimerInstall'].includes(e.name)) events.push(e);
    }
  };
  cdp.on('Tracing.dataCollected', collect);
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,v8,v8.execute,blink.user_timing,gpu,cc,disabled-by-default-devtools.timeline',
  });
  return async (slow: number[][]) => {
    const done = new Promise<void>(resolve => cdp.once('Tracing.tracingComplete', () => resolve()));
    await cdp.send('Tracing.end');
    await done;
    cdp.off('Tracing.dataCollected', collect);
    return { events, slow, frames: stalls(events, slow) };
  };
}

export function stalls(events: Event[], slow: number[][]) {
  const origin = events.find(e => e.name === 'walk')?.ts;
  if (origin === undefined) throw Error('Missing walk mark in Chrome trace');
  const id = (e: Event) => e.pid + '/' + e.tid;
  const threads = new Map(events.filter(e => e.name === 'thread_name').map(e => [id(e), e.args?.name]));
  const relevant = /WebGPU|CommandBuffer::Flush|Present|Backpressure|FireAnimationFrame|TimerFire|FunctionCall|GC|Compile|Pipeline|RunMicrotasks/;
  const steps = events.filter(e => e.dur && relevant.test(e.name));
  return slow.map(([a, b]) => {
    const work: Record<string, number> = {};
    for (const e of steps) {
      const t = (e.ts - origin) / 1000;
      const overlap = Math.min(t + e.dur! / 1000, b) - Math.max(t, a);
      if (overlap < 3) continue;
      const key = [threads.get(id(e)) ?? id(e), e.name, e.args?.data?.functionName].filter(Boolean).join(' ');
      work[key] = Math.max(work[key] ?? 0, Math.round(overlap));
    }
    return { at: Math.round(a), ms: Math.round(b - a), work };
  });
}
