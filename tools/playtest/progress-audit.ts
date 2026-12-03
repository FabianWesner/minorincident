/** Samples visible progress evidence and enabled control diagnostics at the shared one-second audit interval. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import { levelScript } from './level-scripts';
export function createProgressAudit(
  page: Page,
  keysDown: Set<string>,
  capture: (name: string) => Promise<string>,
  log: (entry: object) => void,
) {
  let lastObservation = 0;
  const metroShots = new Set<string>();
  return {
    reset() {
      lastObservation = 0;
    },
    async sample(e: Eyes, ring: { x: number; y: number; z: number } | null, seconds: number) {
      if (Date.now() - lastObservation >= 1000) {
        lastObservation = Date.now();
        log({
          observation: {
            tick: e.tick,
            step: e.step,
            checkpoint: e.checkpoint,
            menu: e.menu,
            text: e.objective,
            player: e.player ? { x: e.player.x, z: e.player.z, hp: e.player.hp, weapon: e.player.current } : null,
            driving: e.driving,
            enemies: e.enemies.map(b => ({ id: b.id, d: b.d, hp: b.hp, max: b.max, drawn: b.drawn, x: b.x, z: b.z })),
            ...levelScript(e.level).lifecycle.describe(e).fields,
            marker: ring,
            noProgressSeconds: seconds,
          },
        });
        await levelScript(e.level).lifecycle.sample({ phase: 'interval', page, log, captures: metroShots, capture });
        if (
          levelScript(e.level).lifecycle.settings().combatAudit ||
          process.env.PLAYTEST_COMBAT_AUDIT === '1' ||
          process.env.PLAYTEST_COMPANION_TRACE === '1'
        ) {
          const damage = await page.evaluate(() => {
            const observation = window as unknown as { __playtestDamage?: unknown[] };
            return observation.__playtestDamage?.splice(0) ?? [];
          });
          if (damage.length) log({ damage });
          const controls = await page.evaluate(() => {
            const g = (window.__SCENE__ as unknown as { game: import('../../src/game/Game').Game }).game;
            const p = g.world.entities.get(1)!;
            const runner = g.world.systems.combat!.runner,
              side = runner.loadout.state.selectedSide,
              slot = runner.loadout.current(side);
            return {
              focus: document.activeElement?.tagName,
              focusElement: document.activeElement?.outerHTML.slice(0, 800),
              centreElement: document.elementFromPoint(640, 360)?.outerHTML.slice(0, 800),
              device: g.world.deviceInput,
              pointer: { held: g.input.pointer.isHeld(0), valid: g.input.pointer.valid },
              keyboard: [...g.input.keyboard.pressed],
              pendingAdmission: p.pendingAdmission,
              storyLock: g.world.storyLock,
              inspection: g.inspect?.enabled,
              frame: g.world.inputFrame,
              staggerUntil: p.combat?.staggerUntil,
              attacks: (window as unknown as { __playtestAttacks: Record<string, number> }).__playtestAttacks,
              selected: side,
              slot,
              definition: runner.loadout.definition(slot.id),
              gunReady: runner.gunReady,
              intent: g.world.controls.snapshot(),
            };
          });
          log({
            controls: {
              tick: e.tick,
              keys: [...keysDown],
              visible: e.enemies.slice(0, 6).map(b => ({ id: b.id, d: b.d, archetype: b.archetype })),
              ...controls,
            },
          });
        }
      }
    },
  };
}
