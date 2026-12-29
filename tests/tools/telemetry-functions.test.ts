import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { cleanEvents, eventTypes, getStats, postEvents, sessionLocation } from '../../functions/_lib/telemetry';
import type { D1Database, D1Result, D1Statement, Env } from '../../functions/_lib/types';

const TOKEN = 'test-token-1234567890';
const HOUR = 3600_000;

/** Minimal D1 facade over node:sqlite so the real Pages Function SQL runs in memory. */
function memoryD1(): { db: DatabaseSync; d1: D1Database } {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0001_init.sql', '0002_debug.sql', '0003_region.sql'])
    db.exec(readFileSync(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'));
  const d1: D1Database = {
    prepare(sql: string): D1Statement {
      const make = (args: unknown[]): D1Statement => ({
        bind: (...values: unknown[]) => make(values),
        run: async (): Promise<D1Result> => {
          const result = db.prepare(sql).run(...(args as (string | number | null)[]));
          return { meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
        },
        first: async <T,>() => {
          const row = db.prepare(sql).get(...(args as (string | number | null)[]));
          return (row ?? null) as T | null;
        },
        all: async <T,>() => ({ results: db.prepare(sql).all(...(args as (string | number | null)[])) as T[] }),
      });
      return make([]);
    },
    async batch(statements: D1Statement[]): Promise<D1Result[]> {
      const results: D1Result[] = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
  };
  return { db, d1 };
}

const env = (d1: D1Database): Env => ({ DB: d1, REPLAYS: {} as Env['REPLAYS'], TELEMETRY_READ_TOKEN: TOKEN });
const hexId = (n: number): string => `${(0xa0000000 + n).toString(16)}-0000-4000-8000-000000000000`;
let nextId = 0x100;
const sessionId = (): string => hexId(nextId++);

async function post(
  d1: D1Database,
  options: {
    now: number;
    player: string;
    events: unknown[];
    session?: string;
    cf?: { country?: string; region?: string; city?: string };
    debug?: boolean;
    duration?: number;
  },
): Promise<string> {
  const session = options.session ?? sessionId();
  const body = {
    v: 1,
    p: options.player,
    s: session,
    c: { d: 'desktop', q: 'high', b: 'webgl', v: 'test-build', vp: '1280x720', ...(options.debug ? { dbg: true } : {}) },
    dur: options.duration ?? 60,
    act: options.duration ?? 60,
    e: options.events,
  };
  const request = new Request('https://test.local/api/t', { method: 'POST', body: JSON.stringify(body) });
  if (options.cf) Object.defineProperty(request, 'cf', { value: options.cf });
  const response = await postEvents(request, env(d1), options.now);
  expect(response.status).toBe(200);
  return session;
}

async function stats(d1: D1Database, query: string, now: number): Promise<Record<string, unknown>> {
  const response = await getStats(new Request(`https://test.local/api/stats?token=${TOKEN}&${query}`), env(d1), now);
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

describe('telemetry strict schema', () => {
  const now = Date.UTC(2026, 11, 21, 12, 0, 0);

  it('accepts level_resume and checkpoint/step event data', () => {
    expect(eventTypes).toContain('level_resume');
    const cleaned = cleanEvents(
      [
        {
          t: 'level_resume',
          ts: now,
          l: 'L1',
          k: 120,
          x: 1.5,
          z: -2,
          d: { id: 'bat', attempt: 'a1', checkpoint: 'bat', step: 'escape' },
        },
        { t: 'death', ts: now, l: 'L1', d: { cause: 'infected', attempt: 'a1', checkpoint: 'bat', step: 'escape' } },
      ],
      now,
    );
    expect(Array.isArray(cleaned)).toBe(true);
    if (!Array.isArray(cleaned)) return;
    expect(cleaned[0].type).toBe('level_resume');
    expect(JSON.parse(cleaned[0].data ?? '{}')).toMatchObject({ id: 'bat', checkpoint: 'bat', step: 'escape' });
  });

  it('still rejects unknown types, fields, keys and oversized or malformed data', () => {
    expect(cleanEvents([{ t: 'level_teleport', ts: now }], now)).toBe('unknown event type');
    expect(cleanEvents([{ t: 'level_start', ts: now, ip: '1.2.3.4' }], now)).toBe('unknown event field ip');
    expect(cleanEvents([{ t: 'level_start', ts: now, d: { BadKey: 1 } }], now)).toBe('bad data');
    expect(cleanEvents([{ t: 'level_start', ts: now, d: { msg: '<script>' } }], now)).toBe('bad data');
    expect(cleanEvents([{ t: 'level_start', ts: now, d: { aaaa: 1, bbbb: 2, cccc: 3, dddd: 4, eeee: 5, ffff: 6, gggg: 7, hhhh: 8, iiii: 9 } }], now)).toBe('bad data');
    const big = { aaaaaaaa: 'x'.repeat(40), bbbbbbbb: 'x'.repeat(40), cccccccc: 'x'.repeat(40), dddddddd: 'x'.repeat(40), eeeeeeee: 'x'.repeat(40), ffffffff: 'x'.repeat(40), gggggggg: 'x'.repeat(40), hhhhhhhh: 'x'.repeat(40) };
    expect(cleanEvents([{ t: 'level_start', ts: now, d: big }], now)).toBe('bad data');
    expect(cleanEvents([{ t: 'render_error', ts: now, d: { kind: 'gpu', msg: 'ok' } }], now)).toHaveLength(1);
  });

  it('reads only country and region from Cloudflare request.cf', () => {
    const request = new Request('https://test.local/api/t');
    Object.defineProperty(request, 'cf', {
      value: { country: 'de', region: ' Bavaria ', city: 'Munich', postalCode: '80331', latitude: '48.1', asn: 3320 },
    });
    expect(sessionLocation(request)).toEqual({ country: 'DE', region: 'Bavaria' });
    const fallback = new Request('https://test.local/api/t');
    Object.defineProperty(fallback, 'cf', { value: { country: 'US', regionCode: 'CA' } });
    expect(sessionLocation(fallback)).toEqual({ country: 'US', region: 'CA' });
    const bad = new Request('https://test.local/api/t');
    Object.defineProperty(bad, 'cf', { value: { country: 'Germany', region: '<script>' } });
    expect(sessionLocation(bad)).toEqual({ country: null, region: null });
    expect(sessionLocation(new Request('https://test.local/api/t'))).toEqual({ country: null, region: null });
  });
});

type SessionView = {
  id: string; player: string; country: string | null; region: string | null; started_at: string; last_seen: string; duration_s: number;
  device: string | null; build: string | null; ended: boolean; live: boolean; levels_started: string[]; levels_completed: string[];
  position: { level: string | null; checkpoint: string | null; step: string | null; last_event_at: string | null };
};

/** Two public players (seven sessions with one gap per bucket, one single session) plus one debug session. */
async function seedJourney(d1: D1Database) {
  const base = Date.UTC(2026, 11, 1, 0, 0, 0);
  const playerA = hexId(1), playerB = hexId(2), debugPlayer = hexId(3);
  const t0 = base;
  const t1 = t0 + 0.5 * HOUR;
  const t2 = t1 + 3 * HOUR;
  const t3 = t2 + 10 * HOUR;
  const t4 = t3 + 48 * HOUR;
  const t5 = t4 + 96 * HOUR;
  const t6 = t5 + 192 * HOUR;
  const finalNow = t6 + 60_000;
  const sessionA0 = await post(d1, {
    now: t0,
    player: playerA,
    cf: { country: 'DE', region: 'Bavaria' },
    duration: 180,
    events: [
      { t: 'level_start', l: 'L1', d: { seed: 1, tier: 'high', attempt: 'a1', checkpoint: 'start', step: 'escape' } },
      { t: 'level_complete', l: 'L1', d: { attempt: 'a1', secs: 120, deaths: 0, kills: 3, damage: 0, checkpoint: 'start', step: 'escape' } },
      { t: 'level_start', l: 'L2', d: { attempt: 'a2', checkpoint: 'start', step: 'none' } },
      { t: 'level_restart', l: 'L2', d: { attempt: 'a2', checkpoint: 'start', step: 'none' } },
      { t: 'quit', l: 'L2', d: { why: 'home', attempt: 'a2', checkpoint: 'axe', step: 'none' } },
    ],
  });
  const sessionA1 = await post(d1, {
    now: t1,
    player: playerA,
    cf: { country: 'FR', region: 'Île-de-France' },
    duration: 150,
    events: [
      { t: 'level_start', l: 'L1', d: { attempt: 'a3', checkpoint: 'start', step: 'escape' } },
      { t: 'checkpoint', l: 'L1', d: { id: 'bat', attempt: 'a3', checkpoint: 'bat', step: 'escape' } },
      { t: 'level_resume', l: 'L1', d: { id: 'bat', attempt: 'a3', checkpoint: 'bat', step: 'escape' } },
      { t: 'level_complete', l: 'L1', d: { attempt: 'a3', secs: 90, deaths: 1, kills: 2, damage: 5, checkpoint: 'bat', step: 'escape' } },
    ],
  });
  const laterSessions: string[] = [];
  for (const [i, at] of [t2, t3, t4, t5, t6].entries())
    laterSessions.push(
      await post(d1, { now: at, player: playerA, cf: { country: 'DE', region: 'Bavaria' }, events: [{ t: 'heartbeat' }], duration: 10 + i }),
    );
  const sessionB = await post(d1, {
    now: base + 5 * HOUR,
    player: playerB,
    cf: { country: 'US', region: 'California' },
    duration: 45,
    events: [{ t: 'level_start', l: 'L1', d: { attempt: 'b1', resumed: true, checkpoint: 'start', step: 'none' } }],
  });
  const sessionDebug = await post(d1, {
    now: t3,
    player: debugPlayer,
    cf: { country: 'DE', region: 'Berlin' },
    debug: true,
    events: [{ t: 'level_start', l: 'L3', d: { attempt: 'd1' } }],
  });
  return { base, t0, t1, t6, finalNow, playerA, sessionA0, sessionA1, laterSessions, sessionB, sessionDebug };
}

describe('telemetry stats aggregation', () => {
  it('stores region on new sessions and leaves the schema free of identifying columns', async () => {
    const { db, d1 } = memoryD1();
    const now = Date.UTC(2026, 11, 1, 0, 0, 0);
    const session = await post(d1, {
      now,
      player: hexId(1),
      cf: { country: 'de', region: 'Bavaria', city: 'Munich' },
      events: [{ t: 'session_start' }],
    });
    const row = await env(d1).DB.prepare('SELECT country, region FROM sessions WHERE session_id = ?').bind(session).first<{ country: string; region: string }>();
    expect(row).toEqual({ country: 'DE', region: 'Bavaria' });
    const columns = (db.prepare('PRAGMA table_info(sessions)').all() as { name: string }[]).map(c => c.name);
    for (const forbidden of ['ip', 'city', 'postal', 'postcode', 'latitude', 'longitude', 'lat', 'lon', 'asn', 'user_agent']) expect(columns).not.toContain(forbidden);
    const unlocated = await post(d1, { now, player: hexId(2), events: [] });
    const empty = await env(d1).DB.prepare('SELECT country, region FROM sessions WHERE session_id = ?').bind(unlocated).first<{ country: string | null; region: string | null }>();
    expect(empty).toEqual({ country: null, region: null });
  });

  it('aggregates returns, regions, replays, levels and resumes', async () => {
    const { d1 } = memoryD1();
    const { finalNow } = await seedJourney(d1);
    const data = await stats(d1, 'days=30&sessions=50', finalNow);
    expect(data.days).toBe(30);
    expect(data.returns).toEqual({
      players: 2,
      returning_players: 1,
      returning_share: 0.5,
      gaps: { under_1h: 1, '1_6h': 1, '6_24h': 1, '1_3d': 1, '3_7d': 1, over_7d: 1 },
      sessions_per_player: { '1': 1, '2': 0, '3_5': 0, '6_10': 1, '11_20': 0, over_20: 0 },
      avg_sessions_per_player: 4,
      resumed: { checkpoint: 1, continue: 1, players: 2 },
    });
    expect(data.regions).toEqual([
      { country: 'DE', region: 'Bavaria', sessions: 6, players: 1 },
      { country: 'FR', region: 'Île-de-France', sessions: 1, players: 1 },
      { country: 'US', region: 'California', sessions: 1, players: 1 },
    ]);
    expect(data.levels_replayed).toEqual([
      { level: 'L1', started_attempts: 3, started_players: 2, finished_attempts: 2, finished_players: 1, replays: 1, restarts: 0, quits: 0 },
      { level: 'L2', started_attempts: 1, started_players: 1, finished_attempts: 0, finished_players: 0, replays: 0, restarts: 1, quits: 1 },
    ]);
  });

});

describe('telemetry session views', () => {
  it('lists recent single sessions with position and debug exclusion', async () => {
    const { d1 } = memoryD1();
    const { t0, t1, t6, finalNow, playerA, sessionA0, sessionA1, laterSessions, sessionB, sessionDebug } = await seedJourney(d1);
    const data = await stats(d1, 'days=30&sessions=50', finalNow);
    const sessions = data.sessions as SessionView[];
    expect(sessions).toHaveLength(8);
    expect(sessions[0]).toMatchObject({
      id: laterSessions[4].slice(0, 8),
      country: 'DE',
      region: 'Bavaria',
      live: true,
      started_at: new Date(t6).toISOString(),
      levels_started: [],
    });
    const a0 = sessions.find(s => s.id === sessionA0.slice(0, 8))!;
    expect(a0).toMatchObject({
      player: playerA.slice(0, 8),
      country: 'DE',
      region: 'Bavaria',
      started_at: new Date(t0).toISOString(),
      last_seen: new Date(t0).toISOString(),
      duration_s: 180,
      device: 'desktop',
      build: 'test-build',
      live: false,
      levels_started: ['L1', 'L2'],
      levels_completed: ['L1'],
      position: { level: 'L2', checkpoint: 'axe', step: 'none', last_event_at: new Date(t0).toISOString() },
    });
    const a1 = sessions.find(s => s.id === sessionA1.slice(0, 8))!;
    expect(a1).toMatchObject({
      country: 'FR',
      region: 'Île-de-France',
      levels_started: ['L1'],
      levels_completed: ['L1'],
      position: { level: 'L1', checkpoint: 'bat', step: 'escape', last_event_at: new Date(t1).toISOString() },
    });
    const b = sessions.find(s => s.id === sessionB.slice(0, 8))!;
    expect(b).toMatchObject({ country: 'US', region: 'California', position: { level: 'L1', checkpoint: 'start', step: 'none' } });
    expect(sessions.some(s => s.id === sessionDebug.slice(0, 8))).toBe(false);

    const limited = (await stats(d1, 'days=30&sessions=2', finalNow)).sessions as SessionView[];
    expect(limited).toHaveLength(2);
    const newest = (await stats(d1, 'days=30&sessions=1', finalNow)).sessions as SessionView[];
    expect(newest).toHaveLength(1);
    expect(newest[0].live).toBe(true);

    const withDebug = await stats(d1, 'days=30&sessions=50&include=debug', finalNow);
    expect((withDebug.sessions as SessionView[]).some(s => s.id === sessionDebug.slice(0, 8))).toBe(true);
    expect(withDebug.regions).toContainEqual({ country: 'DE', region: 'Berlin', sessions: 1, players: 1 });
    expect(withDebug.levels_replayed).toContainEqual({
      level: 'L3',
      started_attempts: 1,
      started_players: 1,
      finished_attempts: 0,
      finished_players: 0,
      replays: 0,
      restarts: 0,
      quits: 0,
    });
    expect((withDebug.returns as { players: number }).players).toBe(3);
  });

  it('buckets old sessions without a region as unknown', async () => {
    const { d1 } = memoryD1();
    const now = Date.UTC(2026, 11, 21, 12, 0, 0);
    const session = await post(d1, { now, player: hexId(4), events: [{ t: 'level_start', l: 'L5', d: { attempt: 'x1' } }] });
    const data = await stats(d1, 'days=1', now);
    expect(data.regions).toEqual([{ country: 'unknown', region: null, sessions: 1, players: 1 }]);
    const sessions = data.sessions as { id: string; position: { level: string; checkpoint: string | null; step: string | null } }[];
    expect(sessions[0].id).toBe(session.slice(0, 8));
    expect(sessions[0].position.level).toBe('L5');
    expect(sessions[0].position.checkpoint).toBeNull();
  });

  it('rejects unauthorized stats requests', async () => {
    const { d1 } = memoryD1();
    const response = await getStats(new Request('https://test.local/api/stats?token=wrong-wrong-wrong-wrong'), env(d1));
    expect(response.status).toBe(401);
  });
});
