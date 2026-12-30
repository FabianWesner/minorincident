// Reuse the decoder across the queue. One outstanding request per worker
// keeps buffers bounded and preserves the worker's simple reply protocol.
export function preparationPool(create: () => Worker, limit: number) {
  const idle: Worker[] = [];
  let active = 0;
  const waiting: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  function pump() {
    while (active < limit && waiting.length) waiting.shift()!();
    if (active || waiting.length) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const worker of idle.splice(0)) worker.terminate();
    }, 5000);
  }
  return function prepare<T>(input: unknown): Promise<T | undefined> {
    if (typeof Worker === 'undefined') return Promise.resolve(undefined);
    return new Promise(resolve => {
      waiting.push(() => {
        active++;
        let thread: Worker | undefined;
        function finish(value?: T) {
          if (thread) {
            thread.onmessage = thread.onmessageerror = thread.onerror = null;
            if (value) idle.push(thread);
            else thread.terminate();
          }
          active--;
          resolve(value);
          pump();
        }
        try {
          thread = idle.pop() ?? create();
          thread.onmessage = e => finish(e.data);
          thread.onmessageerror = thread.onerror = () => finish();
          thread.postMessage(input);
        } catch {
          finish();
        }
      });
      pump();
    });
  };
}
