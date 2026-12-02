/** Exposes the level's browser-only test and audio fixtures alongside its view package. */
import { testApi, audioApi } from './testApi';
export const debugTools = { 'depot-npc-api': testApi, 'depot-audio-api': audioApi };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'depot-npc-api': typeof testApi;
    'depot-audio-api': typeof audioApi;
  }
}
