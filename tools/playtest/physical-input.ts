/** Owns held-key bookkeeping and physical screen-to-WASD movement for a browser session. */
import type { Page } from 'playwright';
import type { Game } from '../../src/game/Game';
import type { Body, Eyes } from './eyes';
const hold = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export const awayKeys = (e: Eyes, b: Body): string[] => {
  const dx = e.view.w / 2 - b.screen.x,
    dy = e.view.h / 2 - b.screen.y,
    out: string[] = [];
  if (Math.abs(dx) > 20) out.push(dx > 0 ? 'KeyD' : 'KeyA');
  if (Math.abs(dy) > 20) out.push(dy > 0 ? 'KeyS' : 'KeyW');
  return out;
};
export const wasdToward = (e: Eyes, sx: number, sy: number): string[] => {
  const dx = sx - e.view.w / 2,
    dy = sy - e.view.h / 2,
    len = Math.hypot(dx, dy) || 1,
    out: string[] = [];
  if (dx / len > 0.38) out.push('KeyD');
  if (dx / len < -0.38) out.push('KeyA');
  if (dy / len > 0.38) out.push('KeyS');
  if (dy / len < -0.38) out.push('KeyW');
  return out;
};
export function createPhysicalInput(page: Page, releaseAim: () => Promise<void>) {
  const keysDown = new Set<string>();
  const press = async (keys: string[]) => {
    for (const k of [...keysDown])
      if (!keys.includes(k)) {
        await page.keyboard.up(k);
        keysDown.delete(k);
      }
    for (const k of keys)
      if (!keysDown.has(k)) {
        await page.keyboard.down(k);
        keysDown.add(k);
      }
  };
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const safe = (x: number, y: number, e: Eyes) => ({ x: clamp(x, 260, e.view.w - 260), y: clamp(y, 120, e.view.h - 170) });
  const walkTowardScreenPoint = async (x: number, y: number) => {
    await releaseAim();
    const movement = await page.evaluate(
      ({ x: sx, y: sy }) => {
        const g = (window as unknown as { __SCENE__?: { game: Game } }).__SCENE__?.game;
        const p = g?.world.entities.get(1)?.transform,
          ground = p && g?.input.cursor.project(sx, sy);
        if (!p || !ground) return null;
        const dx = ground.x - p.x,
          dz = ground.z - p.z,
          a = g!.view.view.azimuth;
        const right = Math.cos(a) * dx - Math.sin(a) * dz,
          down = Math.sin(a) * dx + Math.cos(a) * dz;
        const length = Math.hypot(right, down);
        if (length < 0.2) return null;
        const keys: string[] = [];
        if (Math.abs(right) / length > 0.34) keys.push(right > 0 ? 'KeyD' : 'KeyA');
        if (Math.abs(down) / length > 0.34) keys.push(down > 0 ? 'KeyS' : 'KeyW');
        return { keys, ms: Math.max(120, Math.min(1250, (length / 4.7) * 1000)) };
      },
      { x, y },
    );
    if (!movement) {
      await press([]);
      return;
    }
    await press(movement.keys);
    await hold(movement.ms);
    await press([]);
  };

  return { keysDown, press, safe, walkTowardScreenPoint };
}
