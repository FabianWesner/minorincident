/** Projects visible navigation targets and reads authored or drawn objective rings for the session driver. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { NavigationPolicy } from './navigation-policy';
import { browserLevelConfig } from './level-scripts';
export function createNavigationView(page: Page, visibleOnly: boolean, navigationPolicies: (level: string | null) => NavigationPolicy) {
  /** The ring the player sees: the active marker's live anchor (as markerAnchor() resolves it for the 3D ring). The drawn
   * ring object can still sit at (0, 0, 0) on the first frame of a level, so it is not read directly (10-20: a cached origin ring
   * walked the courier 274 m away in L7). The drawn height is logged once per step for the audit. */
  const markerRing = async (): Promise<{ x: number; y: number; z: number } | null> =>
    page.evaluate(
      ({ strict, config }) => {
        if (strict) {
          const pin = document.querySelector<HTMLElement>('[data-testid="minimap-objective"]');
          const p = window.__SS__!.getEntity(1)?.transform;
          if (!pin || pin.hidden || pin.offsetParent === null || !p) return null;
          return { x: Number(pin.dataset.worldX), y: p.y, z: Number(pin.dataset.worldZ) };
        }
        const lab = window.__SCENE__;
        const m = lab?.game?.world.systems.missions,
          key = m?.state.marker;
        if (!m || !key) return null;
        // The live anchor (Mission.anchor: runtime placement first, authored second), as markerAnchor() draws it: L8 moves its
        // 'l8-route' anchor along the escape route while the authored one stays at the plaza (0, 0).
        const a = m.anchor(config[m.def.id]?.markerAliases[key] ?? key);
        return a ? { x: a.x, y: a.y ?? 0, z: a.z } : null;
      },
      { strict: visibleOnly, config: browserLevelConfig },
    );
  const drawnRing = async (): Promise<number[] | null> =>
    page.evaluate(() => {
      const m = (window.__SS__!.getState().render as { missionMarker?: { visible: boolean; position: number[] } | null }).missionMarker;
      return m?.visible ? m.position.map(v => +v.toFixed(2)) : null;
    });
  /** Where the player would aim for: the ring if on screen, else a point toward the edge arrow. */
  const goalScreen = async (e: Eyes, ring: { x: number; y: number; z: number } | null): Promise<{ x: number; y: number } | null> => {
    const levelGoal = (await navigationPolicies(e.level).locate('screen', e, page)).screen;
    if (levelGoal) return levelGoal;
    if (!e.marker || !e.marker.visible) return null;
    if (!e.marker.offscreen) {
      // The DOM diamond floats 1.8 m above the anchor; click the ring on the ground under it.
      if (ring && e.player && Math.hypot(ring.x - e.player.x, ring.z - e.player.z) < 40)
        return page.evaluate(r => window.__SS__!.input.project(r, 'destination'), ring);
      return { x: e.marker.x, y: e.marker.y + 40 };
    }
    const cx = e.view.w / 2,
      cy = e.view.h / 2;
    return { x: cx + (e.marker.x - cx) * 0.7, y: cy + (e.marker.y - cy) * 0.7 };
  };
  return { markerRing, drawnRing, goalScreen };
}
