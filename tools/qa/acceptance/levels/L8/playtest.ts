/** Owns the L8 decisions and observations used by real-input playtest sessions. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { dodgeWalkKeys } from '../../../../playtest/input';
import type { LevelId } from '../../../../../src/sim/level/level';
import type { Body, Eyes } from '../../../../playtest/eyes';

function arenaThreat(eyes: Eyes): Body | undefined {
  // A travelling attack's ring shows its width, not its reach. Keep moving
  // through the charge instead of stopping when the wind-up ends.
  return (
    eyes.enemies.find(body => {
      if (!body.drawn || !body.arenaBoss) return false;
      if (body.special?.match(/\.(charge|stampede|dive) (telegraph|active)$/)) return body.d < 16;
      return body.tell && body.d < (/throw|debris/.test(body.tell.move) ? 16 : body.tell.r + 4);
    }) ??
    // A close pound or stomp can wind up faster than we can run out of its ring.
    eyes.enemies.find(
      body =>
        body.drawn && body.arenaBoss && (body.archetype === 'infected.gorilla' || body.archetype === 'infected.elephant') && body.d < 6,
    )
  );
}

/** Leave an expanding ring radially. Cross a charge or a throw at right angles.
 * Offer both flanks so a pen wall doesn't pin the player in the attack. */
export function arenaDodgeGoals(p: { x: number; z: number }, enemy: { x: number; z: number }, move?: string) {
  const away = Math.atan2(p.z - enemy.z, p.x - enemy.x);
  const radial = !move || /\.(pound|stomp|swipe|kick|roar)$/.test(move);
  const turns = radial ? [0, 1, -1, 2, -2] : [-2, 2, -1, 1];
  return turns.map(turn => {
    const angle = away + (turn * Math.PI) / 4;
    return { x: p.x + 3 * Math.cos(angle), z: p.z + 3 * Math.sin(angle) };
  });
}

/** Dodge with ordinary movement keys while the combat driver keeps aiming. */
export async function sidestep(
  e: Eyes,
  now: number,
  ctx: { page: Page; state: { keys: string[]; lastCrowdKick: number }; log: (entry: object) => void },
): Promise<void> {
  const { page, state, log } = ctx;
  const threat = arenaThreat(e);
  if (!threat || !e.player || state.keys.length) return;
  const move = threat.tell?.move ?? (threat.special?.endsWith(' active') ? threat.special.split(' ')[0] : undefined);
  const points = await page.evaluate(
    ({ p, goals }) => {
      const input = window.__SS__!.input;
      const goal = goals.find(g => input.visible(g)) ?? goals[0];
      return [input.project(p, 'player'), input.project(goal, 'player')];
    },
    { p: e.player, goals: arenaDodgeGoals(e.player, threat, move) },
  );
  state.keys = dodgeWalkKeys(points[1].x - points[0].x, points[1].y - points[0].y);
  if (now - state.lastCrowdKick > 750) {
    state.lastCrowdKick = now;
    log({ bossTelegraphSidestep: e.tick, enemy: threat.id, d: threat.d, move, r: threat.tell?.r, keys: state.keys });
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
