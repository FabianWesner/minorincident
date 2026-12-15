import { gzip } from 'three/addons/libs/fflate.module.js';
import { saveGzip, type DeferredSaveHost, type SaveStore } from '../sim/progression/Save';

/** Browser host for SaveStore.queue: persist after the frame (idle time, at most ~0.5 s later) and gzip the
 * large mid-level record in fflate's worker, so story-beat autosaves never run the codec inside a simulation
 * update (L9 tick 4766: ~10 ms under Game.saveCampaign → write). */
export function deferredSaveHost(): DeferredSaveHost {
  return {
    schedule: task =>
      typeof requestIdleCallback === 'function' ? void requestIdleCallback(() => task(), { timeout: 500 }) : void setTimeout(task, 0),
    compress: (bytes, done) => {
      try {
        gzip(bytes, saveGzip, done);
      } catch (error) {
        done(error); // No worker (CSP or old engine): SaveStore falls back to the synchronous codec, still off the frame.
      }
    },
    onError: error => console.error('Campaign save failed; continuing with the current game.', error),
  };
}
/** A queued autosave reaches storage before the page is hidden or unloaded; the returned stop also flushes. */
export function flushSavesOnHide(saves: SaveStore): () => void {
  const flush = (event: Event): void => {
    if (event.type === 'pagehide' || document.visibilityState === 'hidden') saves.flush();
  };
  document.addEventListener('visibilitychange', flush);
  addEventListener('pagehide', flush);
  return () => {
    document.removeEventListener('visibilitychange', flush);
    removeEventListener('pagehide', flush);
    saves.flush();
  };
}
