import { calculate, type Rest } from './rest';

self.onmessage = ({ data }: MessageEvent<Rest>) => {
  const result = calculate(data);
  self.postMessage(result, { transfer: result.map(r => r.buffer) });
};
