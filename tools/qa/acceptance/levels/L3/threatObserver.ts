/** Owns the level's read-only threat timing, combat and population observations in the browser. */
import type { Game } from '../../../../../src/game/Game';
import type { ThreatObserverFactory } from '../../../../playtest/threat-observer-policy';
export const createThreatObserver: ThreatObserverFactory = (frameTiming, windows, options) => {
  if (!options.threat) return null;
  const root = window as unknown as {
    __SCENE__?: { game: Game };
    __threatAudit: {
      capturePaused: boolean;
      levels: Record<
        string,
        { frames: number[]; samples: unknown[]; attacks: number; damage: number; deaths: number; squadEvents: unknown[] }
      >;
    };
  };
  root.__threatAudit = { capturePaused: false, levels: {} };
  let bound: Game['world'] | undefined,
    previous = 0,
    previousFight = false;
  const frame = (now: number) => {
    const g = root.__SCENE__?.game,
      w = g?.world,
      m = w?.systems.missions,
      level = w?.scenario;
    const loading = (g as unknown as { loading: boolean } | undefined)?.loading;
    const activeWindow = windows[level ?? ''];
    const step = m?.def.steps.find(s => m.state.steps[s.id].status === 'active')?.id;
    const controllerPhase = (m?.state as unknown as Record<string, { phase?: string }> | undefined)?.[(level ?? '').toLowerCase()]?.phase;
    const fight =
      !!g &&
      !!m &&
      !loading &&
      !g.clock.paused &&
      m.state.phase === 'playing' &&
      !root.__threatAudit.capturePaused &&
      !!activeWindow &&
      (activeWindow.steps.includes(step ?? '') ||
        activeWindow.phases.some(phase => phase === controllerPhase || m.state.states[phase] === true));
    if (w && m && level === 'L3') {
      const row = (root.__threatAudit.levels[level] ??= { frames: [], samples: [], attacks: 0, damage: 0, deaths: 0, squadEvents: [] });
      if (frameTiming && fight && previousFight) row.frames.push(now - previous);
      if (bound !== w) {
        bound = w;
        w.events.on('infected.attack', e => {
          if (e.type === 'infected.attack' && e.targetId === 1) row.attacks++;
        });
        w.events.on('player.damaged', e => {
          if (e.type === 'player.damaged') row.damage += e.amount;
        });
        w.events.on('player.died', () => {
          row.deaths++;
        });
        w.events.on('l3.fallback', e => row.squadEvents.push(e));
        w.events.on('l3.squad-lost', e => row.squadEvents.push(e));
        w.events.on(
          'sim.tick',
          () => {
            if (w.tick % 30) return;
            const p = w.entities.get(1)!,
              alive = w.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission);
            row.samples.push({
              tick: w.tick,
              phase: m.state.l3?.phase,
              health: p.health.current,
              alive: alive.length,
              near: alive.filter(e => Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) < 15).length,
              plaza: alive.filter(e => e.transform.x > -36 && e.transform.x < 2 && e.transform.z > -22 && e.transform.z < 35.5).length,
              squad: m.state.l3?.squad.map(q => {
                const a = w.entities.get(q.id)!;
                return {
                  id: q.id,
                  x: a.transform.x,
                  z: a.transform.z,
                  health: a.health.current,
                  state: a.civilian?.state,
                  speed: a.motion?.speed,
                  following: a.civilian?.ally?.follow?.targetId === 1,
                  incapacitated:
                    (a.civilian?.knockedUntil ?? 0) > w.tick || a.civilian?.state === 'grabbed' || a.civilian?.state === 'bitten',
                };
              }),
              leaderSpeed: p.motion?.speed ?? Math.hypot(p.survivor!.velocity.x, p.survivor!.velocity.z),
              segment: m.state.l3?.segment,
              armoryOfficers:
                m.state.l3 && !m.state.l3.handgunAt
                  ? m.state.l3.officerIds.map(id => {
                      const a = w.entities.get(id)!;
                      return { id, x: a.transform.x, z: a.transform.z };
                    })
                  : undefined,
              position: { x: p.transform.x, z: p.transform.z },
            });
          },
          8,
        ); // Observe after cleanup and resolved motion publication (phase 7).
      }
    }
    previous = now;
    previousFight = fight;
  };
  return frame;
};
