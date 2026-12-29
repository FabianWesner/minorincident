import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchBrowser } from '../browser-pool/client';
import { gpuArgs, output, prepareReview } from './sheets';
const capture = JSON.parse(readFileSync(join(output, 'capture.json'), 'utf8')) as { measurements: { id: string; name: string; x: number; z: number }[] };
const spots = [...new Map(capture.measurements.map(spot => [spot.id, spot])).values()];
const browser = await launchBrowser({ headless: true, args: gpuArgs });
try {
  await prepareReview(browser, spots);
  console.log(`Sheets, reviewer.md and scores-template.json ready in ${output}`);
} finally {
  await browser.close();
}
