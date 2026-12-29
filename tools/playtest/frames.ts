export interface FrameState {
  at: number;
  level: string | null;
  tick: number;
  phase: string | null;
  loading: boolean;
  paused?: boolean;
  x: number;
  z: number;
  /** Renderer node builds so far (shader/pipeline builds started by this page). */
  builds?: number;
}
export interface LongFrame extends FrameState {
  ms: number;
  playMs: number;
  /** Main-thread long-task time (Long Tasks API) inside this frame gap; undefined when the API is unavailable. */
  busyMs?: number;
  /** Renderer node builds started during this frame gap. */
  frameBuilds?: number;
}
/** Where a long frame's time went: this page's main thread / its own shader builds ('game'), or neither ('external':
 * the page was idle while Chrome's shared GPU process or the machine held the frame back, e.g. another browser context
 * of the shared pool rendering or compiling at the same time). Unknown long-task data always counts as 'game'. */
export function longFrameCause(frame: Pick<LongFrame, 'playMs' | 'busyMs' | 'frameBuilds'>): 'game' | 'external' {
  if (frame.busyMs === undefined || frame.frameBuilds === undefined || frame.frameBuilds > 0) return 'game';
  return frame.busyMs < Math.max(50, frame.playMs * 0.2) ? 'external' : 'game';
}

/** Clip an interval to the time after the loading card actually closed. */
export function frameInterval(previous: FrameState, current: FrameState, playableSince: number | null): LongFrame {
  const ms = current.at - previous.at;
  const playMs =
    current.phase === 'playing' && !current.loading && !current.paused && playableSince !== null
      ? Math.max(0, current.at - Math.max(previous.at, playableSince))
      : 0;
  return { ...current, ms, playMs };
}

/** Serialized into the browser by the playtest driver; no imported runtime state. */
export function installFrameProbe(interval: typeof frameInterval, minimumMs = 200): void {
  const root = window as unknown as {
    __name: (f: unknown) => unknown;
    __playtestFrames: LongFrame[];
  };
  root.__name = f => f;
  root.__playtestFrames = [];
  // Long tasks (> 50 ms main-thread work) tell page work from a frame held back outside the page.
  const tasks: [number, number][] = [];
  let longTasks = false;
  try {
    new PerformanceObserver(list => {
      for (const t of list.getEntries()) tasks.push([t.startTime, t.startTime + t.duration]);
      if (tasks.length > 400) tasks.splice(0, tasks.length - 200);
    }).observe({ type: 'longtask', buffered: true });
    longTasks = true;
  } catch {
    // No Long Tasks API: frames keep busyMs undefined and count as game frames.
  }
  const busy = (from: number, to: number) => tasks.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(to, b) - Math.max(from, a)), 0);
  const state = (at: number): FrameState => {
    const g = window.__SCENE__?.game,
      p = g?.world.entities.get(1)?.transform;
    const card = document.querySelector<HTMLElement>('[data-testid=level-transition]');
    return {
      at,
      level: g?.world.scenario ?? null,
      tick: g?.world.tick ?? -1,
      phase: g?.world.systems.missions?.state.phase ?? null,
      loading: !g || g.loading || !!(card && !card.hidden),
      paused: !g || g.clock.paused,
      x: p?.x ?? 0,
      z: p?.z ?? 0,
      builds: g?.view.renderer.nodeBuilds,
    };
  };
  let previous: FrameState | undefined,
    playableSince: number | null = null,
    level: string | null = null;
  const boundary = (s: FrameState) => {
    if (s.loading || s.paused || s.phase !== 'playing' || s.level !== level) playableSince = null;
    if (!s.loading && !s.paused && s.phase === 'playing') playableSince ??= s.at;
    level = s.level;
  };
  // Mutation delivery runs when the loading card hides, before the next RAF.
  // It preserves the first playable interval without counting the load itself.
  new MutationObserver(() => boundary(state(performance.now()))).observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ['hidden'],
    childList: true,
  });
  const frame = (now: number) => {
    const current = state(now);
    boundary(current);
    if (previous && now - previous.at > minimumMs) {
      const long = interval(previous, current, playableSince);
      // Long Tasks entries are delivered after the task ends: read them a little later.
      const at = previous.at,
        builds = current.builds !== undefined && previous.builds !== undefined ? current.builds - previous.builds : undefined;
      setTimeout(
        () => root.__playtestFrames.push({ ...long, frameBuilds: builds, busyMs: longTasks ? Math.round(busy(at, now)) : undefined }),
        300,
      );
    }
    previous = current;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
