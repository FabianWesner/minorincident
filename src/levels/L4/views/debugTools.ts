/** Exposes the level's browser-only test and audio fixtures alongside its view package. */
import { audioFixture } from './audioFixture';
export const debugTools = { 'audio-convoy': audioFixture };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'audio-convoy': typeof audioFixture;
  }
}
