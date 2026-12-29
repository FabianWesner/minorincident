import { seedAnchor } from './seedAnchor';

/** L10 browser-only diagnostic helpers. */
export const debugTools = { 'pursuit-seed-anchor': seedAnchor };
declare module '../../../render/levelTools' {
  interface LevelBrowserTools {
    'pursuit-seed-anchor': typeof seedAnchor;
  }
}
