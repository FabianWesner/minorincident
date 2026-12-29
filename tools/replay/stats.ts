import { parseArgs } from 'node:util';
import { api, defaultBase } from './api';

/** npm run telemetry:stats -- [--days 14] [--json] [--debug] [--sessions [--limit 50]] [--replays [--level L1] [--outcome quit|home|complete|restart|close] [--limit 30]] [--base URL]
 * Prints the play-analytics report (players/day, session length, level funnel, returns, regions, replays per level, deaths and quits with positions, perf per device)
 * or lists recent replays. Needs TELEMETRY_READ_TOKEN (env or repo .env). */
const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '14' },
    json: { type: 'boolean', default: false },
    replays: { type: 'boolean', default: false },
    sessions: { type: 'boolean', default: false },
    level: { type: 'string' },
    outcome: { type: 'string' },
    limit: { type: 'string', default: '30' },
    debug: { type: 'boolean', default: false },
    base: { type: 'string', default: defaultBase },
  },
});

if (values.replays) {
  const query = new URLSearchParams({ limit: values.limit! });
  if (values.level) query.set('level', values.level);
  if (values.outcome) query.set('outcome', values.outcome);
  const { replays } = (await (await api(`replays?${query}`, values.base)).json()) as { replays: Record<string, number | string>[] };
  if (values.json) console.log(JSON.stringify(replays, null, 2));
  else
    for (const r of replays)
      console.log(
        `${r.attempt_id}  ${String(r.level).padEnd(3)} ${String(r.outcome).padEnd(8)} ${String((Number(r.ticks) / 3600).toFixed(1)).padStart(5)} min  ${String(r.chunks).padStart(3)} chunks ${(Number(r.bytes) / 1024).toFixed(0).padStart(6)} KB  ${r.day}  build ${r.build}`,
      );
  console.error(`${replays.length} replays. Replay one with: npm run replay -- <id> --shots 12 --video out.webm`);
} else {
  type Spot = { x: number; z: number; n: number; avg_tick: number };
  const query = new URLSearchParams({ days: values.days! });
  if (values.debug) query.set('include', 'debug');
  if (values.sessions) query.set('sessions', values.limit!);
  const stats = (await (await api(`stats?${query}`, values.base)).json()) as {
    include_debug: boolean;
    debug_sessions: { sessions: number; players: number };
    days: number;
    since: string;
    totals: Record<string, number>;
    players_per_day: { day: string; players: number; sessions: number; avg_min: number }[];
    session_length: { median_s: number; p90_s: number; buckets: Record<string, number> };
    level_funnel: {
      level: string;
      starts: number;
      completes: number;
      completion_rate: number;
      restarts: number;
      quits: number;
      median_clear_s: number;
    }[];
    deaths: { level: string; deaths: number; by_cause: Record<string, number>; hot_spots: Spot[] }[];
    quits: { level: string; hot_spots: Spot[] }[];
    perf: {
      device: string;
      backend: string;
      quality: string;
      samples: number;
      frame_p50_ms: number;
      frame_p95_ms: number;
      sim_ms: number;
      draw_calls: number;
    }[];
    devices: unknown;
    builds: unknown;
    replays: { count: number; bytes: number };
    returns: {
      players: number;
      returning_players: number;
      returning_share: number;
      gaps: Record<string, number>;
      sessions_per_player: Record<string, number>;
      avg_sessions_per_player: number;
      resumed: { checkpoint: number; continue: number; players: number };
    };
    regions: { country: string; region: string | null; sessions: number; players: number }[];
    levels_replayed: {
      level: string;
      started_attempts: number;
      started_players: number;
      finished_attempts: number;
      finished_players: number;
      replays: number;
      restarts: number;
      quits: number;
    }[];
    sessions: {
      id: string;
      player: string;
      country: string | null;
      region: string | null;
      started_at: string;
      last_seen: string;
      duration_s: number;
      device: string | null;
      build: string | null;
      ended: boolean;
      live: boolean;
      levels_started: string[];
      levels_completed: string[];
      position: { level: string | null; checkpoint: string | null; step: string | null; last_event_at: string | null };
    }[];
  };
  if (values.json) console.log(JSON.stringify(stats, null, 2));
  else {
    const t = stats.totals;
    console.log(`Minor Incident play stats, last ${stats.days} days (since ${stats.since})`);
    console.log(stats.include_debug ? '(including ?debug sessions)' : '(public players only: ?debug sessions excluded)');
    console.log(
      `players ${t.players}  sessions ${t.sessions}  returning players ${t.returning_players}  avg session ${t.avg_session_min} min (active ${t.avg_active_min} min)`,
    );
    console.log(
      `debug (own testing): ${stats.debug_sessions.sessions} sessions, ${stats.debug_sessions.players} players${stats.include_debug ? ' (included above)' : ' (--debug adds them)'}`,
    );
    console.log('\nPlayers per day');
    for (const d of stats.players_per_day)
      console.log(`  ${d.day}  players ${String(d.players).padStart(4)}  sessions ${String(d.sessions).padStart(4)}  avg ${d.avg_min} min`);
    const s = stats.session_length;
    console.log(
      `\nSession length: median ${Math.round((s.median_s / 60) * 10) / 10} min, p90 ${Math.round((s.p90_s / 60) * 10) / 10} min  ${JSON.stringify(s.buckets)}`,
    );
    console.log('\nLevel funnel');
    for (const f of stats.level_funnel)
      console.log(
        `  ${f.level}  starts ${f.starts}  completes ${f.completes} (${Math.round(f.completion_rate * 100)}%)  restarts ${f.restarts}  quits ${f.quits}  median clear ${f.median_clear_s}s`,
      );
    const r = stats.returns;
    console.log('\nReturns');
    console.log(
      `  players ${r.players}  returning ${r.returning_players} (${Math.round(r.returning_share * 100)}%)  avg sessions/player ${r.avg_sessions_per_player}`,
    );
    console.log(`  gaps between sessions: ${JSON.stringify(r.gaps)}`);
    console.log(`  sessions per player: ${JSON.stringify(r.sessions_per_player)}`);
    console.log(`  resumed: checkpoint ${r.resumed.checkpoint}  continue ${r.resumed.continue}  players ${r.resumed.players}`);
    console.log('\nRegions');
    for (const x of stats.regions)
      console.log(`  ${x.country}${x.region ? ` / ${x.region}` : ''}  sessions ${x.sessions}  players ${x.players}`);
    console.log('\nLevels started / finished / replays');
    for (const l of stats.levels_replayed)
      console.log(
        `  ${l.level}  started ${l.started_attempts} attempts (${l.started_players} players)  finished ${l.finished_attempts} (${l.finished_players})  replays ${l.replays}  restarts ${l.restarts}  quits ${l.quits}`,
      );
    console.log('\nDeaths (10 m grid, top spots: x z count avg-tick)');
    for (const d of stats.deaths)
      console.log(
        `  ${d.level}  ${d.deaths} deaths  ${JSON.stringify(d.by_cause)}\n      ${d.hot_spots
          .slice(0, 6)
          .map((h: Spot) => `(${h.x},${h.z}) n=${h.n} t=${h.avg_tick}`)
          .join('  ')}`,
      );
    console.log('\nQuits');
    for (const q of stats.quits)
      console.log(
        `  ${q.level}  ${q.hot_spots
          .slice(0, 6)
          .map((h: Spot) => `(${h.x},${h.z}) n=${h.n} t=${h.avg_tick}`)
          .join('  ')}`,
      );
    console.log('\nPerf per device');
    for (const p of stats.perf)
      console.log(
        `  ${p.device}/${p.backend}/${p.quality}  samples ${p.samples}  frame p50 ${p.frame_p50_ms} ms p95 ${p.frame_p95_ms} ms  sim ${p.sim_ms} ms  draw calls ${p.draw_calls}`,
      );
    console.log(
      `\nDevices ${JSON.stringify(stats.devices)}  builds ${JSON.stringify(stats.builds)}  replays ${stats.replays.count} (${(stats.replays.bytes / 1048576).toFixed(1)} MB)`,
    );
    if (values.sessions) {
      console.log(`\nRecent sessions (${stats.sessions.length})`);
      for (const s of stats.sessions)
        console.log(
          `  ${s.id}  player ${s.player}  ${s.country ?? '-'}${s.region ? `/${s.region}` : ''}  ${s.started_at}  ${s.duration_s}s  ${s.device ?? '-'}  build ${s.build ?? '-'}${s.live ? '  LIVE' : ''}\n      started ${JSON.stringify(s.levels_started)}  finished ${JSON.stringify(s.levels_completed)}  at ${s.position.level ?? '-'} / ${s.position.checkpoint ?? '-'} / ${s.position.step ?? '-'} (last event ${s.position.last_event_at ?? '-'})`,
        );
    }
  }
}
