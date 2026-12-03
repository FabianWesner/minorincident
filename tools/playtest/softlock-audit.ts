import type { Game } from '../../src/game/Game';
import type { SoftlockFactory } from './softlock-policy';

/** Optional read-only telemetry for the unchanged real-input playtest policy. */
export function installSoftlockAudit(factories: readonly SoftlockFactory[] = []): void {
  const policies = factories.map(create => create());
  const audit: unknown[] = [];
  (window as unknown as { __softlockAudit: unknown[] }).__softlockAudit = audit;
  let last = -Infinity;
  const sample = (now: number) => {
    requestAnimationFrame(sample);
    const game = (window as unknown as { __SCENE__?: { game: Game } }).__SCENE__?.game;
    const w = game?.world,
      m = w?.systems.missions,
      p = w?.entities.get(1);
    if (!w || !m || !p || !w.scenario || !policies.some(policy => policy.level === w.scenario) || m.state.phase !== 'playing') return;
    const invariant = policies.some(policy => policy.invariant({ w, m, p }));
    if (!invariant && now - last < 500) return;
    last = now;
    const row: Record<string, unknown> = {
      level: w.scenario,
      tick: w.tick,
      at: now,
      step: m.def.steps.find(s => m.state.steps[s.id].status === 'active')?.id,
      player: { x: p.transform.x, z: p.transform.z, hidden: !!p.hidden, hp: p.health.current },
      objective: document.querySelector('[data-testid=mission-tracker]')?.textContent,
    };
    for (const policy of policies) policy.sample({ w, m, p }, row, invariant);
    audit.push(row);
  };
  requestAnimationFrame(sample);
}
