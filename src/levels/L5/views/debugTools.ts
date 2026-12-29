/** Exposes the level's browser-only test and audio fixtures alongside its view package. */
import { audioFixture } from './audioFixture';
export const debugTools = { 'audio-quiet': audioFixture };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'audio-quiet': typeof audioFixture;
  }
}
