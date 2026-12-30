// A browser's worker in node: the module runs in a thread of its own and meets the same `postMessage` and `onmessage`.
import { Worker as Thread } from 'node:worker_threads';

const inside = `
import { parentPort, workerData } from 'node:worker_threads';
globalThis.postMessage = (m, move) => parentPort.postMessage(m, move);
await import(workerData);
parentPort.on('message', data => globalThis.onmessage({ data }));`;
export class NodeWorker {
  onmessage?: (e: { data: unknown }) => void; onerror?: (e: Error) => void;
  private readonly thread: Thread;
  constructor(at: URL) {
    this.thread = new Thread(new URL('data:text/javascript,' + encodeURIComponent(inside)), { workerData: at.href, execArgv: ['--import', 'tsx'] });
    this.thread.on('message', data => this.onmessage?.({ data }));
    this.thread.on('error', e => { console.error(e); this.onerror?.(e as Error); });
  }
  postMessage(m: unknown, move: ArrayBuffer[] = []) { this.thread.postMessage(m, move); }
  terminate() { void this.thread.terminate(); }
}
