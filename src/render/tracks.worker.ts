import { TrackRaster, type PrintDelta } from './FootprintMask';
const raster = new TrackRaster();
self.onmessage = ({ data }: MessageEvent<{ job: PrintDelta; buffer: Uint8Array }>) => {
  const result = raster.paint(data.job, data.buffer);
  self.postMessage(result, { transfer: [result.data.buffer as ArrayBuffer] });
};
