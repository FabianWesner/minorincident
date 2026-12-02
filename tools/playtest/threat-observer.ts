import type { Game } from '../../src/game/Game';
import type { HealthBars } from '../../src/render/HealthBars';

/** Read-only receipts for real-input threat acceptance. Serialized into the page;
 * it never supplies inputs or changes actors, clocks, health or mission state. */
export function installThreatObserver(
  frameTiming = true,
  windows: Record<string, { steps: string[]; phases: string[] }> = {},
  options: { threat: boolean; l6Hold: boolean; scream: boolean; l6HoldPhases?: string[] } = { threat: true, l6Hold: false, scream: false },
): void {
  function installL6HoldObserver(): FrameRequestCallback {
    const root = window as unknown as { __SCENE__?: { game: Game }; __l6HoldAudit: Record<string, unknown> };
    const samples: unknown[] = [],
      attempts: unknown[] = [],
      frames: number[] = [],
      frameTicks: number[] = [];
    const near = new Set<number>(),
      contact = new Set<number>(),
      arrivals = new Set<number>(),
      shelter = new Set<number>();
    const attackers = new Set<number>(),
      playerAttackers = new Set<number>();
    const barViolations: { tick: number; missingHero: boolean; overlap: number[] }[] = [];
    let barFrames = 0;
    let playerStrikes = 0,
      playerHits = 0,
      playerDamage = 0;
    root.__l6HoldAudit = { samples, attempts, frames, frameTicks, barFrames, barViolations };
    let bound: Game['world'] | undefined,
      previous = 0,
      previousHold = false,
      loadedAt = 0,
      playable = false;
    const frame = (now: number) => {
      const g = root.__SCENE__?.game,
        w = g?.world,
        m = w?.systems.missions,
        s = m?.state.l6;
      const loading = (g as unknown as { loading: boolean } | undefined)?.loading;
      const hold =
        !!s && (options.l6HoldPhases ?? []).includes(s.phase) && !loading && !g!.clock.paused && !root.__l6HoldAudit.capturePaused;
      if (hold && previousHold) {
        frames.push(now - previous);
        frameTicks.push(w!.tick);
      }
      previous = now;
      previousHold = hold;
      if (s && m!.state.phase === 'playing' && !loading && !g!.clock.paused && (w!.entities.get(1)?.health.current ?? 0) > 0) {
        const bars = (
          g!.view as unknown as {
            healthBars?: { snapshot: HealthBars['snapshot']; heroScreen: { left: number; top: number; right: number; bottom: number } };
          }
        ).healthBars;
        const hero = bars?.heroScreen;
        const missingHero = !hero || !Object.values(hero).every(Number.isFinite);
        const overlap = hero
          ? (bars?.snapshot().bars ?? [])
              .filter(
                b =>
                  w!.entities.get(b.id)?.civilian?.survivor?.mode === 'follow' &&
                  b.x + b.width / 2 + b.gap >= hero.left &&
                  b.x - b.width / 2 - b.gap <= hero.right &&
                  b.y + b.height / 2 + b.gap >= hero.top &&
                  b.y - b.height / 2 - b.gap <= hero.bottom,
              )
              .map(b => b.id)
          : [];
        root.__l6HoldAudit.barFrames = ++barFrames;
        if ((missingHero || overlap.length) && barViolations.length < 20) barViolations.push({ tick: w!.tick, missingHero, overlap });
      }
      if (bound === w && !playable && !loading && m?.state.phase === 'playing') {
        playable = true;
        loadedAt = now;
        root.__l6HoldAudit.loadedPerf = structuredClone(window.__SS__!.perf());
      }
      if (w?.scenario === 'L6' && m && s && bound !== w) {
        bound = w;
        loadedAt = now;
        const c = (m.controller as unknown as { level: { spawn(n: number, doors: number[], wave: number): number } }).level;
        const spawn = c.spawn.bind(c);
        c.spawn = (n, doors, wave) => {
          const state = w.systems.missions!.state.l6!,
            start = state.spawnLog.length;
          const cap = w.systems.infected!.population.living >= w.systems.infected!.population.cap;
          const reserved =
            wave <= 3 &&
            w.systems.infected!.population.living >=
              w.systems.infected!.population.cap - (state.entries ?? []).reduce((sum, e) => sum + e.remaining, 0);
          const result = spawn(n, doors, wave);
          if (wave <= 2) for (const row of state.spawnLog.slice(start)) arrivals.add(row.id);
          attempts.push({
            tick: w.tick,
            phase: state.phase,
            n,
            doors,
            wave,
            spawned: result,
            refused: n - result,
            reason: result < n ? (cap ? 'cap' : reserved ? 'reserved-entry-budget' : 'offscreen-or-snap') : null,
          });
          return result;
        };
        w.events.on('infected.attack', e => {
          if (e.type !== 'infected.attack') return;
          attackers.add(e.sourceId);
          if (e.targetId === 1) {
            playerAttackers.add(e.sourceId);
            playerStrikes++;
            if (e.amount > 0) {
              playerHits++;
              playerDamage += e.amount;
            }
          }
        });
        w.events.on('sim.tick', () => {
          if (w.scenario !== 'L6' || !w.systems.missions?.state.l6) return;
          const state = w.systems.missions.state.l6,
            p = w.entities.get(1)!,
            active = w.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.infected?.hidden);
          for (const e of active) {
            const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z);
            if (d <= 15) near.add(e.id);
            if (d <= 3) contact.add(e.id);
            if (arrivals.has(e.id) && e.transform.x >= -18 && e.transform.x <= 24 && e.transform.z >= -14 && e.transform.z <= 8)
              shelter.add(e.id);
            if (e.combat?.attacking || e.infected?.human?.mode === 'bite') {
              attackers.add(e.id);
              if (e.infected?.human?.targetId === 1) playerAttackers.add(e.id);
            }
          }
          if (w.tick % 60) return;
          samples.push({
            tick: w.tick,
            phase: state.phase,
            seconds: (w.tick - state.breach1At) / 60,
            leaderX: state.leaderX,
            leaderZ: state.leaderZ,
            paused: state.paused,
            checkpoint: w.systems.missions.state.checkpoint,
            spawned: state.spawnLog.length,
            alive: active.length,
            shelterAlive: active.filter(e => e.transform.x >= -18 && e.transform.x <= 24 && e.transform.z >= -14 && e.transform.z <= 8)
              .length,
            near15: active.filter(e => Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z) <= 15).length,
            attacking: active.filter(e => e.combat?.attacking).length,
            attackingPlayer: active.filter(e => e.combat?.attacking && e.infected?.human?.targetId === 1).length,
            attackingInSecond: attackers.size,
            attackingPlayerInSecond: playerAttackers.size,
            playerStrikesInSecond: playerStrikes,
            playerHitsInSecond: playerHits,
            playerDamageInSecond: playerDamage,
            reached15: near.size,
            reached3: contact.size,
            shelterArrivals: shelter.size,
            player: { x: p.transform.x, z: p.transform.z, hp: p.health.current },
            deaths: w.systems.missions.state.stats.deaths,
            survivors: state.survivors.reduce(
              (counts, r) => {
                counts[r.status] = (counts[r.status] ?? 0) + 1;
                return counts;
              },
              {} as Record<string, number>,
            ),
            refusals: 'spawnRefusals' in state ? { ...state.spawnRefusals } : null,
          });
          attackers.clear();
          playerAttackers.clear();
          playerStrikes = playerHits = playerDamage = 0;
          root.__l6HoldAudit.final = {
            tick: w.tick,
            wallSinceLoadMs: performance.now() - loadedAt,
            perf: window.__SS__!.perf(),
            spawnLog: state.spawnLog,
            gates: state.gates,
            entries: state.entries,
          };
        });
      }
    };
    return frame;
  }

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

  /** Read-only L3/L4 fight telemetry for real keyboard/mouse runs. */
  function installL3L4ThreatObserver(
    frameTiming = true,
    windows: Record<string, { steps: string[]; phases: string[] }> = {},
  ): FrameRequestCallback {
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
      if (w && m && (level === 'L3' || level === 'L4')) {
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
                phase: m.state.l3?.phase ?? m.state.l4?.phase,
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
  }

  const observers: FrameRequestCallback[] = [];
  if (options.l6Hold) observers.push(installL6HoldObserver());
  if (options.scream)
    (window as unknown as { __startScreamObserver: () => void }).__startScreamObserver = () => {
      const observe = installScreamObserver();
      observe(0);
      observers.push(observe);
    };
  if (options.threat) observers.push(installL3L4ThreatObserver(frameTiming, windows));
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
    let crossingContent;
    if (w.scenario === 'L9') {
      const inView = (at: { x: number; y: number; z: number }) => {
        if (Math.hypot(at.x - p.transform.x, at.z - p.transform.z) > 35 || !api.input.visible(at)) return false;
        const q = api.camera.project(at.x, at.y, at.z);
        return Math.abs(q[0]) < 0.9 && Math.abs(q[1]) < 0.8;
      };
      const accents = (
        g.view.scene.getObjectByName('night-accents') as unknown as
          | {
              set?: {
                points: { kind: string; x: number; y: number; z: number }[];
                fires: { x: number; z: number }[];
              };
            }
          | undefined
      )?.set;
      const practicals = accents?.points.filter(a => a.kind !== 'stud' && inView(a)).length ?? 0;
      const fires = accents?.fires.filter(a => inView({ ...a, y: 0.6 })).length ?? 0;
      const landmarks =
        w.systems.districts?.districts.flatMap(d =>
          d.decay.placements.filter(
            a =>
              /^(veh\.|bld\.|kit\.)/.test(a.assetId) &&
              !d.decay.removed.includes(a.id) &&
              inView({
                x: a.position[0] + d.origin[0],
                y: (a.visualAabb.min[1] + a.visualAabb.max[1]) / 2,
                z: a.position[2] + d.origin[1],
              }),
          ),
        ).length ?? 0;
      const perf = api.perf();
      crossingContent = {
        practicals,
        fires,
        landmarks,
        kills: m.state.stats.kills,
        drawCalls: perf.drawCalls,
        triangles: perf.triangles,
        simMs: perf.simMs,
        heapMB: perf.heapBytes === null ? null : perf.heapBytes / 1048576,
        liveCount: perf.infected?.liveCount ?? 0,
        patrols: Object.keys(
          (m.controller as unknown as { level?: { state?: { encounters?: { ids?: Record<string, unknown> } } } }).level?.state?.encounters
            ?.ids ?? {},
        ).filter(key => key.startsWith('crossing-patrol-')).length,
      };
    }
    samples.push({
      level: w.scenario,
      tick: w.tick,
      seconds: m.state.stats.time,
      step,
      crossingContent,
      player: { ...p.transform },
      mega: w.systems.megaPursuit
        ? structuredClone({ ...w.systems.megaPursuit.state, entity: w.systems.megaPursuit.entity()?.transform })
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
      worldMarkerVisible: w.scenario === 'L8' && !m.state.states.breached ? (g.view.getState().missionMarker?.visible ?? false) : undefined,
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
