/** Exposes the level's browser-only test and audio fixtures alongside its view package. */
import { testApi } from './testApi';
export const debugTools = { 'zoo-boarding-api': testApi };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'zoo-boarding-api': typeof testApi;
  }
}
