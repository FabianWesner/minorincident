// Diagnostic (PO 2026-11-30 "Walking through an empty space without any fights"): L10 complete-route encounter timeline.
// A contact tick = a living ordinary infected (not the Mega) within 12 m of the courier. Logs every gap between contacts
// longer than 30 s (from/to position and step), group releases, scare emergences and (with `census`) a 10 s census.
// Usage: node --import tsx/esm tools/qa/diag/l10-encounter-timeline.ts <low|high> [census]
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { insideCureHangar } from '../../../src/levels/L10/data/story';

const tier = (process.argv[2] ?? 'low') as 'low' | 'high', census = process.argv[3] === 'census';
const campaign = preset('L10-default'); campaign.settings.quality = tier;
const t0 = Date.now();
const gaps: { from: number; to: number; s: number; at: [number, number]; until: [number, number]; step: string }[] = [];
const r = await runLevel('L10', 'complete', Number(process.env.SEED ?? 1), undefined, 'auto', campaign, undefined, 0, {
  quality: tier,
  beforeBegin: world => {
    let last = 0, lastAt: [number, number] = [0, 0], lastStep = '', released = 0;
    world.events.on('mission.signal', e => { if (e.type === 'mission.signal' && /scare/.test(e.name)) console.log(JSON.stringify({ signal: e.name, s: +(e.tick / 60).toFixed(1) })); });
    world.events.on('player.died', e => { const p = world.entities.get(1)!.transform; console.log(JSON.stringify({ died: +(e.tick / 60).toFixed(1), at: [Math.round(p.x), Math.round(p.z)] })); });
    let mega: { x: number; z: number; tick: number } | null = null;
    world.events.on('sim.tick', () => {
      const boss = (world as unknown as { megaPursuit?: { state: { mode: string }; entity(): { transform: { x: number; z: number } } | undefined } }).megaPursuit, me = boss?.entity();
      if (process.env.MEGA && me && boss!.state.mode !== 'dead') {
        if (mega && mega.tick === world.tick - 1) { const d = Math.hypot(me.transform.x - mega.x, me.transform.z - mega.z); if (d > .6) console.log(JSON.stringify({ megaStep: +d.toFixed(3), s: +(world.tick / 60).toFixed(2), mode: boss!.state.mode, at: [Math.round(me.transform.x), Math.round(me.transform.z)] })); }
        mega = { x: me.transform.x, z: me.transform.z, tick: world.tick };
      }
      if (me && process.env.MEGATRACE && Math.abs(world.tick - Number(process.env.MEGATRACE)) <= 4) {
        const id = (me as unknown as { id: number }).id, r = (boss as unknown as { radius: number }).radius;
        console.log(JSON.stringify({ contactsAt: world.tick, mode: boss!.state.mode, at: [+me.transform.x.toFixed(2), +me.transform.z.toFixed(2)], r, contacts: world.solids.staticContacts(me.transform as never, r, id) }));
      }
      // MEGATRACE=<tick>: log every write to the Mega's transform x/z with its stack from 3 ticks before that tick.
      const traceAt = Number(process.env.MEGATRACE ?? -1);
      if (me && traceAt > 0 && world.tick >= traceAt - 3 && world.tick <= traceAt + 1 && !(me.transform as { __traced?: boolean }).__traced) {
        const t = me.transform as unknown as Record<string, number> & { __traced?: boolean };
        for (const key of ['x', 'z']) {
          let value = t[key];
          Object.defineProperty(t, key, { configurable: true, enumerable: true, get: () => value, set: (v: number) => {
            if (Math.abs(v - value) > .05) console.log(JSON.stringify({ write: key, tick: world.tick, from: +value.toFixed(3), to: +v.toFixed(3), stack: new Error().stack!.split('\n').slice(2, Number(process.env.DEPTH ?? 7)).map(l => l.trim().replace(/\(.*\/src\//, '(src/')) }));
            value = v;
          } });
        }
        Object.defineProperty(t, '__traced', { value: true, enumerable: false });
      }
      const m = world.missions!.state, p = world.entities.get(1)!;
      if (m.phase !== 'playing' || m.states['cure-installed']) return;
      const at: [number, number] = [Math.round(p.transform.x), Math.round(p.transform.z)];
      const step = Object.entries(m.steps).find(([, v]) => (v as { status: string }).status === 'active')?.[0] ?? '-';
      const enc = (world as unknown as { l10Encounters?: { state: { released?: string[] } } }).l10Encounters;
      const rel = enc?.state.released ?? [];
      if (rel.length > released) { console.log(JSON.stringify({ released: rel.slice(released), s: +(world.tick / 60).toFixed(1), at })); released = rel.length; }
      let near = Infinity, n30 = 0, alive = 0;
      for (const e of world.infected!.active) {
        if (e.health.current <= 0 || e.corpse || e.infected?.pursuit) continue;
        alive++;
        const d = Math.hypot(e.transform.x - p.transform.x, e.transform.z - p.transform.z);
        near = Math.min(near, d); if (d < 30) n30++;
      }
      const safe = insideCureHangar(p.transform) || !!world.storyLock || p.health.current <= 0;
      if (near <= 12 || safe) {
        const s = (world.tick - last) / 60;
        if (s > 30 && !safe) gaps.push({ from: +(last / 60).toFixed(1), to: +(world.tick / 60).toFixed(1), s: +s.toFixed(1), at: lastAt, until: at, step: lastStep });
        last = world.tick; lastAt = at; lastStep = step;
      }
      if (census && world.tick % (process.env.EVERY ? Number(process.env.EVERY) : 600) === 0 && world.tick >= Number(process.env.FROM ?? 0) * 60) console.log(JSON.stringify({ s: world.tick / 60, at, step, alive, n30, near: +near.toFixed(0), since: +((world.tick - last) / 60).toFixed(0), sleep: world.chunks?.sleepingInfectedNear?.(p.transform), bike: !!world.vehicles?.bicycle.riding, who: process.env.WHO ? world.infected!.active.filter(e => e.health.current > 0 && !e.corpse && !e.infected?.pursuit).map(e => `${e.archetype.slice(9, 14)}:${e.infected!.cureRegion?.slice(0, 4) ?? '-'}:${e.infected!.state}:${Math.round(e.transform.x - p.transform.x)},${Math.round(e.transform.z - p.transform.z)}:${Object.entries((world as unknown as { l10Encounters?: { state: { spawned: Record<string, number> } } }).l10Encounters?.state.spawned ?? {}).find(([, id]) => id === e.id)?.[0] ?? e.id}`) : undefined, spawned: process.env.WHO ? Object.keys((world as unknown as { l10Encounters?: { state: { spawned: Record<string, number> } } }).l10Encounters?.state.spawned ?? {}).length : undefined }));
    });
  },
});
console.log(JSON.stringify({ gaps }));
console.log(JSON.stringify({ longest: Math.max(0, ...gaps.map(g => g.s)), done: r.outcome, time: r.time, deaths: r.deaths, furthest: r.furthestObjective, blocker: r.blocker, wall: (Date.now() - t0) / 1000 }));
