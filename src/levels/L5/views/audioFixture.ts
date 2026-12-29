/** Owns the level's offline audio fixture using production cue banks and the production audio graph. */
import type { OfflineRender, AudioFixture } from '../../../debug/audioHarness';
import { ambienceTiers } from '../../../data/audioCues';
import { dbGain } from '../../../audio/acoustics';
function playL5Quiet({ play }: OfflineRender): void {
  // The first 60 s of L5 as the production rules play them (E23-AC14): no music at all, the W5 beds (wind, fire) at the W5 gain, a distant
  // collapse, an infected's breathing now and then, two signs of life (a knock, a clang) and one machine-gun burst.
  for (const bed of ambienceTiers[5].beds) play(`bed.${bed}`, 0, { loop: true, gain: dbGain(-16) });
  for (const t of [14, 33, 49]) play('ambient.collapse', t, { position: { x: 30, z: -30 } });
  for (const t of [9, 31, 52]) play('infected.vocal', t, { position: { x: 12, z: 5 }, gain: 0.6 });
  for (const t of [20, 35]) play(t === 20 ? 'door.wood' : 'impact.body.metal', t, { position: { x: 14, z: 2 } });
  for (let k = 0; k < 6; k++) play('action.weapon.army-mg', 41 + k * 0.1, { position: { x: 0, z: -2 }, dry: true });
}

export const audioFixture: AudioFixture = { id: 'l5-quiet', duration: 60, play: playL5Quiet };
declare module '../../../debug/audioHarness' {
  interface LevelAudioScenarios {
    'l5-quiet': true;
  }
}
