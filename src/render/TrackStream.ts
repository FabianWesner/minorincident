import { printDelta, TRACK_SIZE, type PrintWindow, type PrintResult } from './FootprintMask';
/** One transferable HIGH mask. A slow job can only queue the latest window.
 * Keep showing the previous image at its own centre until the new one arrives. */
export class TrackStream {
  private worker?: Worker;
  private prior: PrintWindow['tracks'] = [];
  private active?: PrintWindow;
  private queued?: PrintWindow;
  private buffer: Uint8Array = new Uint8Array(TRACK_SIZE * TRACK_SIZE * 4);
  private resolve?: () => void;
  ready?: Promise<void>;
  constructor(
    private readonly present: (job: PrintWindow, result: PrintResult) => void,
    private readonly fallback: () => void,
  ) {}
  request(tracks: PrintWindow['tracks'], tick: number, x: number, z: number) {
    const job = { tracks: tracks.slice(), tick, x, z };
    if (this.active) {
      this.queued = job;
      return;
    }
    this.ready = new Promise(done => {
      this.resolve = done;
    });
    this.send(job);
  }
  private send(job: PrintWindow) {
    this.active = job;
    try {
      if (!this.worker) {
        this.worker = new Worker(new URL('./tracks.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = ({ data }: MessageEvent<PrintResult>) => {
          if (!this.active) return;
          this.buffer = data.data;
          this.present(this.active, data);
          this.active = undefined;
          if (this.queued) {
            const next = this.queued;
            this.queued = undefined;
            this.send(next);
          } else this.finish();
        };
        this.worker.onerror = () => this.fail();
      }
      this.worker.postMessage({ job: printDelta(this.prior, job), buffer: this.buffer }, [this.buffer.buffer as ArrayBuffer]);
      this.prior = job.tracks;
    } catch {
      this.fail();
    }
  }
  private finish() {
    this.resolve?.();
    this.resolve = undefined;
    this.ready = undefined;
  }
  private fail() {
    this.dispose();
    this.fallback();
  }
  dispose() {
    this.worker?.terminate();
    this.prior = [];
    this.worker = this.active = this.queued = undefined;
    this.finish();
  }
}
