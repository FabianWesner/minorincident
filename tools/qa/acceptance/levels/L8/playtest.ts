/** Owns the L8 decisions and observations used by real-input playtest sessions. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { dodgeWalkKeys } from '../../../../playtest/input';
import type { LevelId } from '../../../../../src/sim/level/level';
import type { Body, Eyes } from '../../../../playtest/eyes';

/** Selects the visible arena telegraph that calls for a physical sidestep. */
export function arenaTelegraph(eyes: Eyes): Body | undefined {
  return eyes.player
    ? eyes.enemies.find(body => body.drawn && body.tell && body.d < (/throw|debris/.test(body.tell.move) ? 16 : body.tell.r + 4))
    : undefined;
}

/** Sidesteps a visible boss telegraph while retaining the existing movement choice. */
export async function sidestep(
  e: Eyes,
  now: number,
  ctx: { page: Page; state: { keys: string[]; lastCrowdKick: number }; log: (entry: object) => void },
): Promise<void> {
  const { page, state, log } = ctx;
  const tell = arenaTelegraph(e);
  if (tell && e.player && !state.keys.length) {
    const tx = tell.x - e.player.x,
      tz = tell.z - e.player.z,
      td = Math.hypot(tx, tz) || 1;
    const points = await page.evaluate(
      ({ p, goal }) => [window.__SS__!.input.project(p, 'player'), window.__SS__!.input.project(goal, 'player')],
      { p: e.player, goal: { x: e.player.x - (tz / td) * 3, z: e.player.z + (tx / td) * 3 } },
    );
    state.keys = dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y);
    if (now - state.lastCrowdKick > 750) {
      state.lastCrowdKick = now;
      log({ bossTelegraphSidestep: e.tick, enemy: tell.id, d: tell.d, r: tell.tell!.r, keys: state.keys });
    }
  }
}

/** Installs the L7-to-L8 calm handover observer. */
export async function installHandover(page: Page, previous: LevelId | undefined): Promise<void> {
  if (process.env.PLAYTEST_HANDOVER_AUDIT === '1') {
    const predecessor = JSON.stringify(previous);
    await page.addInitScript(`window.__playtestHandoverAudit = []; (() => {
    let sawPrevious=false,start=null,done=false;
    const visible=e=>!!e&&!e.hidden&&e.offsetParent!==null,q=id=>document.querySelector('[data-testid="'+id+'"]');
    const frame=now=>{const g=window.__SCENE__?.game;
      if(g?.world.scenario===${predecessor}&&g.world.systems.missions?.state.phase==='playing') sawPrevious=true;
      if(sawPrevious&&!done&&g?.world.scenario==='L8'&&!g.loading&&!g.clock.paused&&g.world.systems.missions?.state.phase==='playing'){
        start??=now;const text=q('objective-text')?.textContent??'',pin=visible(q('minimap-objective')),marker=visible(q('mission-marker'));
        const breached=!!g.world.systems.missions.state.states.breached;
        const sample={elapsedMs:now-start,tick:g.world.tick,text,pin,marker,breached};
        const previous=window.__playtestHandoverAudit.at(-1);
        if(!previous||now-start-previous.elapsedMs>=500||breached){window.__playtestHandoverAudit.push(sample);if(breached)done=true;}
      } requestAnimationFrame(frame);};requestAnimationFrame(frame);
  })();`);
  }
}

/** Writes and evaluates the calm handover receipt. */
export async function reportHandover(page: Page, out: string, tag: string): Promise<boolean> {
  let handoverReady = true;
  if (process.env.PLAYTEST_HANDOVER_AUDIT === '1') {
    const audit = (await page.evaluate('window.__playtestHandoverAudit')) as {
      elapsedMs: number;
      text: string;
      pin: boolean;
      marker: boolean;
      breached: boolean;
    }[];
    writeFileSync(join(out, `handover-audit-${tag}.json`), JSON.stringify(audit, null, 2));
    const calm = audit.filter(s => !s.breached);
    handoverReady = calm.length > 0 && calm[0].elapsedMs <= 2000 && calm.every(s => !s.text.trim() && !s.pin && !s.marker);
  }
  return handoverReady;
}

/** Waits briefly for the calm handover sample and validates the final receipt. */
export async function waitHandover(page: Page): Promise<void> {
  if (process.env.PLAYTEST_HANDOVER_AUDIT === '1')
    await page
      .waitForFunction('window.__playtestHandoverAudit?.some(s => !s.breached && !s.text.trim() && !s.pin && !s.marker)', null, {
        timeout: 2500,
      })
      .catch(() => undefined);
}
export function assertHandover(ready: boolean): void {
  assert.ok(ready, 'L8 must have no objective, destination pin or minimap marker during the calm after handover (L8-02)');
}
