/** L4 hold fairness probe (l4-hold-fair, 2026-11-30): the native complete bot plays L4 up to the line-1 checkpoint (as the browser
 * `--checkpoints line-1` segment starts there); from then on, for WINDOW s, POLICY decides the courier's input:
 *  - complete: the native complete bot unchanged (axe at arm's length, MG on chasers, backs off a crowd of 4, medkits);
 *  - stand:    the browser driver before the fix: MG held on the nearest visible infected within 20 m, steps away only when 3 are within
 *              5 m or the nearest is within 2.5 m (clamped to the driver's box x -25..-18, z -10..10), never the axe, never a medkit;
 *  - kite:     MG on the nearest; any infected within KITE m (default 3.5) -> walk directly away from the close ones (nav detour) while firing.
 * Reports deaths in the window (and in the war phase), damage per source archetype/move, and hits per death.
 * Usage: POLICY=stand TIER=high node --import tsx/esm tools/qa/diag/l4-hold-fair.ts [seed] */
import { runLevel } from '../../sim-runner/levels';
import { emptyInput } from '../../../src/input/InputFrame';
import { visibleThreats, dist } from '../../../src/debug/bot/helpers';
import { Walker } from '../../../src/debug/bot/Walker';
import { l4Emergence } from '../../../src/levels/L4/data';
const emergenceCount = l4Emergence.length;
const seed = Number(process.argv[2] ?? 1), tier = (process.env.TIER ?? 'low') as 'low' | 'high', policy = process.env.POLICY ?? 'complete';
const windowS = Number(process.env.WINDOW ?? 200), kiteM = Number(process.env.KITE ?? 3.5);
const dmg = new Map<string, number>(), deaths: string[] = [];
let startAt = 0, warDeaths = 0, hits = 0;
const done = false;
const walker = new Walker();
// Origin class of an infected: wire (perimeter-pressure breach approaches), street (authored emergence mouths), other (turned refugees, flanks, alphas).
let originOf: (id: number) => string = () => '?';
let detour: { x: number; z: number; until: number } | null = null;
try { await runLevel('L4', 'complete', seed, 900, 'auto', undefined, undefined, 0, { quality: tier, stopWhen: w => done || (startAt > 0 && w.tick - startAt > windowS * 60), beforeBegin: w => {
  const apply = w.applyInput.bind(w);
  originOf = id => { const o = w.missions!.state.l4?.origin?.[id]; return o === undefined ? 'other' : o >= emergenceCount ? 'wire' : 'street'; };
  w.applyInput = (frame, scheme) => {
    const p = w.entities.get(1)!, s = w.missions!.state.l4;
    // TRACE=1: every 5 s, who presses the courier (focus/target = courier) vs the live horde, and how close.
    if (process.env.TRACE && startAt && (w.tick - startAt) % 300 === 0) {
      const live = w.infected!.active.filter(e => e.health.current > 0 && !e.hidden), on = live.filter(e => e.infected?.l1?.focusId === 1 || e.infected?.l1?.targetId === 1 || e.infected?.heardTargetId === 1);
      const near = (r: number) => live.filter(e => dist(e.transform, p.transform) < r).length;
      console.log('trace', `+${((w.tick - startAt) / 60) | 0}s`, s?.phase, 'hp', p.health.current | 0, 'live', live.length, 'onCourier', on.length, 'chasing', on.filter(e => e.infected?.l1?.mode === 'chase' || e.infected?.l1?.mode === 'bite').length, '<5m', near(5), '<10m', near(10), 'soldiers', (() => { const live = (s?.soldierIds ?? []).map(id => w.entities.get(id)).filter(e => e && e.health.current > 0 && !e.hidden && !e.infection); return `${live.length}@${live.map(e => `${e!.transform.x.toFixed(0)},${e!.transform.z.toFixed(0)}`).join(' ')}`; })(), 'at', p.transform.x.toFixed(0), p.transform.z.toFixed(0),
        'near5 by origin', JSON.stringify(live.filter(e => dist(e.transform, p.transform) < 5).reduce((m, e) => { const k = originOf(e.id); m[k] = (m[k] ?? 0) + 1; return m; }, {} as Record<string, number>)));
    }
    if (!startAt || policy === 'complete' || s?.phase !== 'war' || p.health.current <= 0 || w.missions!.state.phase !== 'playing') { apply(frame, scheme); return; }
    const f = emptyInput(), here = p.transform;
    const threats = visibleThreats(w, here, 20), t = threats[0];
    const slot = w.combat!.runner.loadout.activeEntries().find(entry => entry.id === 'weapon.army-mg');
    if (t && slot) { const dx = t.transform.x - here.x, dz = t.transform.z - here.z, d = Math.hypot(dx, dz) || 1;
      f.selectedSlot = slot; f.right.held = true; f.aim = { x: dx / d, z: dz / d }; f.aimPoint = { x: t.transform.x, z: t.transform.z }; f.aimSource = 'pointer'; f.strafe = true; }
    if (policy === 'stand' && t) {
      const crowd = threats.filter(e => dist(e.transform, here) < 5).length;
      if (crowd >= 3 || dist(t.transform, here) < 2.5) {
        const to = { x: Math.max(-25, Math.min(-18, here.x + (here.x - t.transform.x))), z: Math.max(-10, Math.min(10, here.z + (here.z - t.transform.z))) };
        const dx = to.x - here.x, dz = to.z - here.z, d = Math.hypot(dx, dz);
        if (d > .3) f.move = { x: dx / d, z: dz / d };
      }
    }
    if (policy === 'kite') {
      const close = threats.filter(e => dist(e.transform, here) < kiteM);
      if (close.length && !(detour && w.tick < detour.until)) {
        // Away from the centroid of the close ones, 6 m, via the walker's connected detour.
        const cx = close.reduce((a, e) => a + e.transform.x, 0) / close.length, cz = close.reduce((a, e) => a + e.transform.z, 0) / close.length;
        const at = walker.detour(w, { x: here.x + (here.x - cx) * 3, z: here.z + (here.z - cz) * 3 }, { x: cx, z: cz });
        detour = at ? { ...at, until: w.tick + 45 } : null;
      }
      if (detour && w.tick < detour.until && dist(here, detour) > .6) { const dx = detour.x - here.x, dz = detour.z - here.z, d = Math.hypot(dx, dz) || 1; f.move = { x: dx / d, z: dz / d }; }
      else if (!close.length) { detour = null; const hold = p.survivor!.checkpoint, d = dist(here, hold); if (d > 3 && !t) f.move = { x: (hold.x - here.x) / d, z: (hold.z - here.z) / d }; }
    }
    apply(f, scheme);
  };
  w.events.on('checkpoint.set' as never, e => { const c = e as unknown as { id: string; tick: number }; if (c.id === 'line-1' && !startAt) { startAt = c.tick; console.log('line-1 at', c.tick, 'checkpoint', JSON.stringify(w.entities.get(1)!.survivor?.checkpoint), 'war s', ((c.tick - w.missions!.state.l4!.warAt) / 60).toFixed(0), 'courier hp', w.entities.get(1)!.health.current | 0); } });
  w.events.on('combat.hit', e => {
    if (e.type !== 'combat.hit' || e.targetId !== 1 || e.amount <= 0 || !startAt || done) return;
    const src = w.entities.get(e.sourceId), key = `${src?.archetype ?? 'none'} ${e.actionId}`; hits++;
    dmg.set(key, (dmg.get(key) ?? 0) + e.amount);
  });
  w.events.on('player.died', e => { if (!startAt || done) return; const s = w.missions!.state.l4!; if (s.phase === 'war') warDeaths++;
    const p = w.entities.get(1)!.transform;
    deaths.push(`t${e.tick} +${((e.tick - startAt) / 60).toFixed(0)}s ${s.phase} at ${p.x.toFixed(1)},${p.z.toFixed(1)} hits ${hits} within5=${visibleThreats(w, p, 5).length}`); hits = 0; });

} }); } catch (error) { if (!String(error).includes('stopped')) throw error; }
console.log('policy', policy, 'tier', tier, 'seed', seed, 'window', windowS, 's deaths', deaths.length, 'war deaths', warDeaths);
console.log(deaths.join('\n'));
console.log([...dmg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${v.toFixed(0).padStart(5)} ${k}`).join('\n'));
process.exit(0);
