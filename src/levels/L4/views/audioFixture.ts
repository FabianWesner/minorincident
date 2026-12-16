/** Owns the level's offline audio fixture using production cue banks and the production audio graph. */
import type { OfflineRender, AudioFixture } from '../../../debug/audioHarness';
import { BusRadio } from '../../../audio/BusRadio';
import { l4 } from '../data';
async function playConvoyMusic({ request, context, graph, stats }: OfflineRender): Promise<void> {
  const recordingUrl = (format: string) =>
    request.source === 'score' ? `/assets/audio/score-calm-L4.${format}` : BusRadio.recordingUrl(format);
  let recording: AudioBuffer | undefined;
  for (const format of ['webm', 'm4a']) {
    try {
      const response = await fetch(recordingUrl(format));
      if (!response.ok) throw new Error(`Score request failed: ${response.status}`);
      recording = await context.decodeAudioData(await response.arrayBuffer());
      break;
    } catch {
      /* Match the live stream's codec fallback. */
    }
  }
  if (!recording) throw new Error(`Offline score could not decode: ${request.source}`);
  const source = context.createBufferSource(),
    trim = context.createGain();
  source.buffer = recording;
  source.loop = true;
  if (request.source === 'score') {
    // Streamed deck at 0.5, trimmed to 0.3 while the convoy radio is playing.
    trim.gain.value = 0.15;
    source.connect(trim).connect(graph.buses.music);
  } else {
    const high = context.createBiquadFilter(),
      low = context.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 280;
    low.type = 'lowpass';
    low.frequency.value = l4.radio.cabHz;
    trim.gain.value = l4.radio.gain;
    source.connect(high).connect(low).connect(trim).connect(graph.buses.vehicles);
  }
  source.start(0);
  stats.scoreVoices = 1;
}

export const audioFixture: AudioFixture = { id: 'l4-convoy-music', duration: 10, play: playConvoyMusic };
declare module '../../../debug/audioHarness' {
  interface LevelAudioScenarios {
    'l4-convoy-music': true;
  }
}
