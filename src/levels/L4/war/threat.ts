/**
 * L4 siren targeting support (PO 2026-12-21): once the siren calls Bravo, stale courier focus orders of the war are
 * released (committed melee and soldier orders stay); the shared target choice then picks the nearest sensed threat.
 */
import type { LevelFourWar } from '../LevelFourWar';

/** Clear stale courier focus/pressure orders at the siren; soldier orders stay, and melee or a committed attack keeps its victim. */
export function releaseCourierOrders(war: LevelFourWar): void {
  const tick = war.world.tick;
  for (const e of war.infected.active) {
    const b = e.infected,
      brain = b?.human;
    if (!b || e.health.current <= 0 || e.hidden) continue;
    if (b.state === 'attack' || b.specialAttack || b.grabUntil > tick || brain?.mode === 'bite' || e.combat?.attacking) continue;
    if (b.pressureTarget?.id === 1) delete b.pressureTarget;
    if (brain && brain.focusId === 1) {
      delete brain.focusId;
      delete brain.focusUntil;
      delete brain.focusBiasM;
    }
  }
}
