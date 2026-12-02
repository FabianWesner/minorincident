/** Owns the level's session ending and bounded-resume behavior. */
import { ordinaryEndingPolicy, type EndingPolicy } from '../../../../playtest/ending-policy';
import { captureEnding, captureHandoverFrom, endingScreen, watchingEnding, consoleAction, finishCampaign, saveYield } from './playtest';
export const endingPolicy: EndingPolicy = {
  ...ordinaryEndingPolicy,
  resumable: true,
  decide(eyes) {
    return { endingScreen: endingScreen(eyes), watchingEnding: watchingEnding(eyes), consoleAction: consoleAction(eyes) };
  },
  fork() {
    const state = { creditsVisibleAt: 0 },
      endingShots = new Set<string>();
    return {
      ...endingPolicy,
      async act(event) {
        if (event.phase === 'capture') await captureEnding(event.eyes, { ...event, state, endingShots });
        if (event.phase === 'handover') await captureHandoverFrom(event.previous, event.page, event.capture);
        if (event.phase === 'yield') await saveYield(event.page, event.quality, event.log);
        if (event.phase === 'finish') return finishCampaign(event.eyes, event);
        return undefined;
      },
    };
  },
};
