/**
 * Side-effect module: installs every level package's audio part (src/levels/LN/views/audio.ts) into the shared cue
 * tables. Imported by the browser composition root through src/levels/views.ts and by the audio build tool; render-free.
 */
import { installLevelAudio } from '../audio/levelAudio';
import { levelOneAudio } from './L1/views/audio';
import { levelTwoAudio } from './L2/views/audio';
import { levelThreeAudio } from './L3/views/audio';
import { levelFourAudio } from './L4/views/audio';
import { levelFiveAudio } from './L5/views/audio';
import { levelSixAudio } from './L6/views/audio';
import { levelSevenAudio } from './L7/views/audio';
import { levelEightAudio } from './L8/views/audio';
import { levelNineAudio } from './L9/views/audio';
import { levelTenAudio } from './L10/views/audio';

installLevelAudio({
  L1: levelOneAudio,
  L2: levelTwoAudio,
  L3: levelThreeAudio,
  L4: levelFourAudio,
  L5: levelFiveAudio,
  L6: levelSixAudio,
  L7: levelSevenAudio,
  L8: levelEightAudio,
  L9: levelNineAudio,
  L10: levelTenAudio,
});
