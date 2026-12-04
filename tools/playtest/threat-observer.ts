import { l10PursuitOf } from '../../src/levels/L10/services';
import type { Game } from '../../src/game/Game';
import type { ThreatSample, ThreatObserverFactory } from './threat-observer-policy';

/** Read-only receipts for real-input threat acceptance. Serialized into the page;
 * it never supplies inputs or changes actors, clocks, health or mission state. */
export function installThreatObserver(
  frameTiming = true,
  windows: Record<string, { steps: string[]; phases: string[] }> = {},
  options: { threat: boolean; hold?: boolean; scream: boolean; holdPhases?: string[] } = { threat: true, scream: false },
  factories: readonly ThreatObserverFactory[] = [],
  samplePolicies: readonly ThreatSample[] = [],
): void {
  function installScreamObserver(): FrameRequestCallback {
    let bound: unknown;
    const bind = () => {
      const w = (window.__SCENE__ as unknown as { game?: Game })?.game?.world;
      if (!w?.systems.missions || bound === w.systems.missions) return;
      bound = w.systems.missions;
      w.events.on('sim.tick', () => {
        if (w.tick % 120) return;
        const actors = [...w.entities.iterate()]
          .filter(e => e.infected?.alphaType === 'screamer')
          .map(e => ({
            id: e.id,
            hp: e.health.current,
            at: { ...e.transform },
            brain: {
              state: e.infected!.state,
              targetId: e.infected!.targetId,
              cooldown: e.infected!.cooldown,
              specialAttack: e.infected!.specialAttack,
            },
            courier: { ...w.entities.get(1)!.transform },
          }));
        if (actors.length)
          void (window as unknown as { qaAlphaReceipt(e: unknown): Promise<void> }).qaAlphaReceipt({
            tick: w.tick,
            level: w.scenario,
            actors,
          });
      });
      w.events.on('telegraph', event => {
        if (event.type === 'telegraph' && 'special' in event && (event.special === 'alpha.roar' || event.special === 'scream'))
          void (window as unknown as { qaScreamCapture(e: unknown): Promise<void> }).qaScreamCapture({
            ...event,
            level: w.scenario,
            warning: event.special === 'alpha.roar' ? 'alpha-roar' : 'scream',
          });
      });
      w.events.on('noise', event => {
        if (event.type === 'noise' && event.kind === 'scream')
          void (window as unknown as { qaScreamCapture(e: unknown): Promise<void> }).qaScreamCapture({ ...event, level: w.scenario });
      });
    };
    return bind;
  }

  const observers = factories.flatMap(factory => {
    const observer = factory(frameTiming, windows, options);
    return observer ? [observer] : [];
  });
  if (options.scream)
    (window as unknown as { __startScreamObserver: () => void }).__startScreamObserver = () => {
      const observe = installScreamObserver();
      observe(0);
      observers.push(observe);
    };
  const root = window as unknown as {
    __SCENE__?: { game: Game };
    __threatPlaytestAudit: { samples: unknown[]; fightFrames: unknown[]; captureEpoch: number };
    __playtestAttacks?: Record<string, number>;
  };
  const samples: unknown[] = [],
    fightFrames: unknown[] = [];
  root.__threatPlaytestAudit = { samples, fightFrames, captureEpoch: 0 };
  let previousCaptureEpoch = 0;
  let previous = 0,
    previousTick = -1,
    previousLevel: string | null = null,
    lastSample = 0,
    wasFight = false;
  const visible = (id: string) => {
    const e = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  };
  const frame = (now: number) => {
    const g = root.__SCENE__?.game,
      w = g?.world,
      m = w?.systems.missions,
      api = window.__SS__;
    if (!g || !w || !m || !api) return;
    const loading = (g as unknown as { loading: boolean }).loading;
    const p = w.entities.get(1),
      playing = !loading && !g.clock.paused && m.state.phase === 'playing';
    const enemies = w?.systems.infected?.active.filter(e => e.health.current > 0 && !e.hidden && !e.infected?.hidden) ?? [];
    const step = m.def.steps.find(s => m.state.steps[s.id].status === 'active')?.id;
    const activeWindow = windows[w.scenario ?? ''];
    const controllerPhase = (m.state as unknown as Record<string, { phase?: string }>)[(w.scenario ?? '').toLowerCase()]?.phase;
    const combatPhase =
      !!activeWindow &&
      (activeWindow.steps.includes(step ?? '') ||
        activeWindow.phases.some(phase => phase === controllerPhase || m.state.states[phase] === true));
    const fight = playing && !!p && combatPhase;
    const captureEpoch = root.__threatPlaytestAudit.captureEpoch;
    if (
      frameTiming &&
      captureEpoch === previousCaptureEpoch &&
      fight &&
      wasFight &&
      w.scenario === previousLevel &&
      w.tick > previousTick &&
      previous
    )
      fightFrames.push({ level: w.scenario, tick: w.tick, step, ms: now - previous, simMs: g.simMs, simTickMs: g.simTickMs });
    previousCaptureEpoch = captureEpoch;
    previous = now;
    previousTick = w.tick;
    previousLevel = w.scenario;
    wasFight = fight;
    if (!playing || !p || now - lastSample < 500) return;
    lastSample = now;
    const figures = api.crowdFigures().filter(f => f.drawn),
      drawn = new Map(figures.map(f => [f.id, f]));
    const onScreen = enemies.filter(e => {
      const f = drawn.get(e.id);
      if (!f || !api.input.visible(e.transform)) return false;
      const at = f.joints?.head ?? [e.transform.x, e.transform.y, e.transform.z];
      const screen = api.camera.project(at[0], at[1], at[2]);
      return screen[0] >= -1 && screen[0] <= 1 && screen[1] >= -1 && screen[1] <= 1;
    });
    const runners = onScreen
      .filter(e => e.archetype === 'infected.runner' && (e.motion?.speed ?? 0) > 0.5)
      .map(e => {
        const f = drawn.get(e.id)!,
          a = f.joints?.hip,
          b = f.joints?.head;
        const lean = a && b ? (Math.atan2(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.abs(b[1] - a[1])) * 180) / Math.PI : null;
        return {
          id: e.id,
          state: e.infected?.state,
          variant: e.infected?.variant,
          model: e.infected?.model,
          appearance: f.appearance,
          clip: f.clip,
          speed: e.motion?.speed,
          leanDegrees: lean,
        };
      });
    const vehicleId = w.systems.vehicles?.active,
      vehicle = vehicleId == null ? undefined : w.entities.get(vehicleId);
    // L9's objective bearing can cross the open ground between the dressed
    // lanes. Count actual projected content there, rather than minimap dots.
    const extra = Object.assign({}, ...samplePolicies.map(sample => sample({ g, w, m, p, api })));
    samples.push({
      level: w.scenario,
      tick: w.tick,
      seconds: m.state.stats.time,
      step,
      ...extra,
      player: { ...p.transform },
      mega: l10PursuitOf(w)
        ? structuredClone({ ...l10PursuitOf(w)!.state, entity: l10PursuitOf(w)!.entity()?.transform })
        : null,
      followerAlarm: (w.levelServices.L7 as unknown as { encounters?: { state?: { alarm?: unknown } } } | undefined)?.encounters?.state
        ?.alarm,
      group: (
        w.levelServices.L7 as unknown as { encounters?: { corridorGroup?: () => unknown } } | undefined
      )?.encounters?.corridorGroup?.(),
      followerAlarmVisible: visible('survivor-world-cue'),
      followerAlarmArrowVisible: visible('survivor-cue-arrow'),
      hp: p.health.current,
      damageTaken: m.state.stats.damage,
      deaths: m.state.stats.deaths,
      vehicleArmor: vehicle ? { id: vehicle.id, current: vehicle.health.current, max: vehicle.health.max } : null,
      attacks: Object.values(root.__playtestAttacks ?? {}).reduce((sum, n) => sum + n, 0),
      quality: document.querySelector<HTMLSelectElement>('[data-testid="setting-quality"]')?.value,
      camera: g.view.view.getState(),
      breached: !!m.state.states.breached,
      chargeActive: !!m.state.states['charge-active'],
      objectiveVisible: visible('objective-text') || visible('objective-tracker'),
      markerVisible: visible('mission-marker'),
      minimapObjectiveVisible: visible('minimap-objective'),
      visibleInfected: onScreen.map(e => e.id),
      runners,
      aliveInfected: enemies.length,
      nearestInfected: [...enemies]
        .sort(
          (a, b) =>
            Math.hypot(a.transform.x - p.transform.x, a.transform.z - p.transform.z) -
            Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z),
        )
        .slice(0, 8)
        .map(e => ({
          id: e.id,
          x: e.transform.x,
          z: e.transform.z,
          distance: Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z),
          drawn: drawn.has(e.id),
          projected: api.camera.project(e.transform.x, e.transform.y, e.transform.z),
        })),
      followers: [...w.entities.iterate()]
        .filter(e => e.civilian?.survivor?.mode === 'follow' || e.companion?.state === 'follow' || e.escort?.state === 'follow')
        .map(e => ({
          id: e.id,
          hp: e.health.current,
          boarded: e.passengerOf !== undefined,
          speed: e.motion?.speed,
          x: e.transform.x,
          z: e.transform.z,
          state: e.civilian?.state,
          injured: e.civilian?.survivor?.injured,
          dangerUntil: e.civilian?.dangerUntil,
          knockedUntil: e.civilian?.knockedUntil,
          allyRunSpeed: e.civilian?.ally?.runSpeed,
          blocker: w.solids.blockingBody(e.id)?.id,
          distanceToPlayer: Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z),
        })),
    });
  };
  if (options.threat) observers.push(frame);
  const observe: FrameRequestCallback = now => {
    requestAnimationFrame(observe);
    for (const observer of observers) observer(now);
  };
  requestAnimationFrame(observe);
}
